/**
 * Story 6.2: the checked migration runner (`npm run db:migrate`) and the CI
 * `migrate` job. Each case runs against its own scratch database, copied from a
 * template that the runner itself migrated with --init.
 */

import { rmSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  REPO_MIGRATIONS,
  TEMPLATE_DB,
  SCRATCH_DB,
  REPO_COUNT,
  PROBE_USER,
  PROBE_PASSWORD,
  urlFor,
  probeUrl,
  admin,
  scratch,
  recreate,
  state,
  fixtureFolder,
  folders,
  runner,
  cli,
  tag,
} from "./migration-runner-setup";

beforeAll(async () => {
  await admin(async (c) => {
    await c.query(`DROP DATABASE IF EXISTS ${SCRATCH_DB} WITH (FORCE)`);
    await c.query(`DROP DATABASE IF EXISTS ${TEMPLATE_DB} WITH (FORCE)`);
    await c.query(`DROP ROLE IF EXISTS ${PROBE_USER}`);
    await c.query(`CREATE ROLE ${PROBE_USER} LOGIN PASSWORD '${PROBE_PASSWORD}'`);
    // An owner that isn't a superuser needs to act as the role to hand it a database (PostgreSQL 16).
    await c.query(`GRANT ${PROBE_USER} TO CURRENT_USER`);
  });
  await recreate(TEMPLATE_DB);
  // The template is migrated by the CLI itself, from nothing, with --init.
  const result = await cli(["--init"], urlFor(TEMPLATE_DB, { name: PROBE_USER, password: PROBE_PASSWORD }));
  expect(result.code, result.output).toBe(0);
}, 60_000);

beforeEach(async () => {
  await recreate(SCRATCH_DB, TEMPLATE_DB);
});

afterAll(async () => {
  await admin(async (c) => {
    await c.query(`DROP DATABASE IF EXISTS ${SCRATCH_DB} WITH (FORCE)`);
    await c.query(`DROP DATABASE IF EXISTS ${TEMPLATE_DB} WITH (FORCE)`);
    await c.query(`DROP ROLE IF EXISTS ${PROBE_USER}`);
  });
  for (const dir of folders) rmSync(dir, { recursive: true, force: true });
});

describe("migration runner against a database", () => {
  it("up to date: lists applied, nothing pending, exit 0, writes nothing", async () => {
    const before = await state();
    const result = await cli(["--check-only"], probeUrl);
    expect(result.code, result.output).toBe(0);
    expect(result.output).toContain(`Database: ${SCRATCH_DB} on localhost`);
    expect(result.output).toContain(`Applied (${REPO_COUNT}): 0000_init, `);
    expect(result.output).toContain("0009_app_role");
    expect(result.output).toContain("0010_mask_sign_in_addresses");
    expect(result.output).toContain("Pending: nothing pending");
    expect(result.output).not.toContain(PROBE_USER);
    expect(result.output).not.toContain(PROBE_PASSWORD);

    const apply = await cli([], probeUrl);
    expect(apply.code, apply.output).toBe(0);
    expect(await state()).toEqual(before);
  });

  it("Neon shape: row ids 1-7, then 9 onward (id 8 missing) pass with nothing pending", async () => {
    // Shift every id from 8 up by one, as on Neon after the removed duplicate row 8.
    await scratch((c) => c.query("UPDATE drizzle.__drizzle_migrations SET id = -id WHERE id >= 8"));
    await scratch((c) => c.query("UPDATE drizzle.__drizzle_migrations SET id = -id + 1 WHERE id < 0"));
    const { promise, lines } = runner(REPO_MIGRATIONS, { apply: false });
    const result = await promise;
    expect(result.applied).toHaveLength(REPO_COUNT);
    expect(result.appliedNow).toEqual([]);
    expect(lines).toContain("Pending: nothing pending");
  });

  it("pending, apply on: prints it, applies it, the after-check passes", async () => {
    const folder = fixtureFolder("CREATE TABLE fixture_applied (id integer);");
    const { promise, lines } = runner(folder);
    const result = await promise;
    expect(result.appliedNow.map((m) => m.tag)).toEqual(["9999_fixture"]);
    expect(lines).toContain("Pending (1): 9999_fixture");
    expect(lines).toContain(`After: applied (${REPO_COUNT + 1}), nothing pending`);
    const after = await state();
    expect(after.rows).toHaveLength(REPO_COUNT + 1);
    expect(after.tables).toContain("public.fixture_applied");
  });

  it("pending, check-only: prints it, writes nothing, exit 1", async () => {
    const folder = fixtureFolder("CREATE TABLE fixture_applied (id integer);");
    const before = await state();
    const { promise, lines } = runner(folder, { apply: false });
    await expect(promise).rejects.toThrow("pending while apply is off");
    expect(lines).toContain("Pending (1): 9999_fixture");
    expect(await state()).toEqual(before);
  });

  it("unknown row: exit 1, names the row id, no change", async () => {
    await scratch((c) => c.query("INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (900000, 'deadbeef', 1)"));
    const before = await state();
    const result = await cli([], probeUrl);
    expect(result.code).toBe(1);
    expect(result.output).toContain("Row id 900000");
    expect(await state()).toEqual(before);
  });

  it("gap: the 0006 row missing while 0008 is present names 0006", async () => {
    await scratch((c) => c.query("DELETE FROM drizzle.__drizzle_migrations WHERE hash = $1", [tag("0006").hash]));
    const before = await state();
    const { promise } = runner(REPO_MIGRATIONS);
    await expect(promise).rejects.toThrow(/Gap: 0006_documents/);
    expect(await state()).toEqual(before);
  });

  it("duplicate: the 0007 row twice names 0007", async () => {
    const m = tag("0007");
    await scratch((c) => c.query("INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)", [m.hash, m.when]));
    const before = await state();
    const { promise } = runner(REPO_MIGRATIONS);
    await expect(promise).rejects.toThrow(/duplicate of 0007_odt_documents/);
    expect(await state()).toEqual(before);
  });

  it("edited file: an applied file whose hash differs names the row", async () => {
    const folder = fixtureFolder();
    appendFileSync(join(folder, "0003_hiring_roles_candidates.sql"), "\n-- edited\n");
    const before = await state();
    const { promise } = runner(folder);
    await expect(promise).rejects.toThrow(/Row id 4: hash differs from 0003_hiring_roles_candidates\.sql/);
    expect(await state()).toEqual(before);
  });

  it("no table: an empty database without --init creates nothing, exit 1", async () => {
    await recreate(SCRATCH_DB);
    const result = await cli([], probeUrl);
    expect(result.code).toBe(1);
    expect(result.output).toContain("drizzle.__drizzle_migrations does not exist");
    expect(await state()).toEqual({ rows: [], tables: [] });
    const schemas = await scratch((c) => c.query("SELECT 1 FROM pg_namespace WHERE nspname = 'drizzle'"));
    expect(schemas.rowCount).toBe(0);
  });

  it("failing SQL: the row is absent and the earlier state is intact, exit 1", async () => {
    const folder = fixtureFolder("CREATE TABLE fixture_half (id integer);\n--> statement-breakpoint\nSELECT * FROM no_such_table;");
    const before = await state();
    const { promise } = runner(folder);
    await expect(promise).rejects.toThrow(/no_such_table/);
    expect(await state()).toEqual(before);
  });

  it("releases its advisory lock", async () => {
    await runner(REPO_MIGRATIONS).promise;
    const free = await scratch((c) =>
      c.query("SELECT pg_try_advisory_lock(hashtext('hiring-dashboard:migrations')) AS ok"),
    );
    expect(free.rows[0].ok).toBe(true);
  });

  it("a failed sign-in does not print the user or password", async () => {
    const result = await cli(["--check-only"], urlFor(SCRATCH_DB, { name: PROBE_USER, password: "wrong-Pw-551" }));
    expect(result.code).toBe(1);
    expect(result.output).not.toContain(PROBE_USER);
    expect(result.output).not.toContain("wrong-Pw-551");
  });
});
