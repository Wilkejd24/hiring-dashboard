import { execFile } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  checkHistory,
  MigrationError,
  migrationUrl,
  readRepoMigrations,
  redact,
  runMigrations,
  type RepoMigration,
} from "@/src/platform/migrations";
import { TEST_DATABASE_URL } from "./test-env";

/**
 * Story 6.2: the checked migration runner (`npm run db:migrate`) and the CI
 * `migrate` job. Each case runs against its own scratch database, copied from a
 * template that the runner itself migrated with --init.
 */
const run = promisify(execFile);
const REPO_MIGRATIONS = "db/migrations";
const TEMPLATE_DB = "hiring_dashboard_migrate_template";
const SCRATCH_DB = "hiring_dashboard_migrate_scratch";
/** How many migrations the repo holds, so these tests need no edit when one is added. */
const REPO_COUNT: number = JSON.parse(readFileSync(join(REPO_MIGRATIONS, "meta", "_journal.json"), "utf8")).entries.length;
// A role with a distinctive name and password, to prove the CLI never prints them.
const PROBE_USER = "mig_probe_q7x";
const PROBE_PASSWORD = "Pr0be-pw-Zk93";

function urlFor(database: string, user?: { name: string; password: string }): string {
  const url = new URL(TEST_DATABASE_URL);
  url.pathname = `/${database}`;
  if (user) {
    url.username = user.name;
    url.password = user.password;
  }
  return url.toString();
}

const scratchUrl = urlFor(SCRATCH_DB);
const probeUrl = urlFor(SCRATCH_DB, { name: PROBE_USER, password: PROBE_PASSWORD });

async function withClient<T>(url: string, fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

const admin = <T>(fn: (client: Client) => Promise<T>) => withClient(TEST_DATABASE_URL, fn);
const scratch = <T>(fn: (client: Client) => Promise<T>) => withClient(scratchUrl, fn);

async function recreate(database: string, template?: string) {
  await admin(async (c) => {
    await c.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await c.query(`CREATE DATABASE ${database}${template ? ` TEMPLATE ${template}` : ""} OWNER ${PROBE_USER}`);
  });
}

type State = { rows: { id: number; hash: string; created_at: string }[]; tables: string[] };

async function state(): Promise<State> {
  return scratch(async (c) => {
    const schema = await c.query("SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS exists");
    const rows = schema.rows[0].exists
      ? (await c.query("SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id")).rows
      : [];
    const tables = (
      await c.query("SELECT table_schema || '.' || table_name AS t FROM information_schema.tables WHERE table_schema IN ('public', 'drizzle') ORDER BY 1")
    ).rows.map((r) => r.t as string);
    return { rows, tables };
  });
}

/** A copy of the repo migrations, optionally with one extra fixture migration. */
function fixtureFolder(extraSql?: string): string {
  const dir = mkdtempSync(join(tmpdir(), "hd-migrations-"));
  cpSync(REPO_MIGRATIONS, dir, { recursive: true });
  if (extraSql !== undefined) {
    const journalPath = join(dir, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf8"));
    const last = journal.entries[journal.entries.length - 1];
    journal.entries.push({ idx: last.idx + 1, version: "7", when: last.when + 1000, tag: "9999_fixture", breakpoints: true });
    writeFileSync(journalPath, JSON.stringify(journal, null, 2));
    writeFileSync(join(dir, "9999_fixture.sql"), extraSql);
  }
  folders.push(dir);
  return dir;
}
const folders: string[] = [];

function runner(folder: string, opts: { apply?: boolean; init?: boolean; url?: string } = {}) {
  const lines: string[] = [];
  const promise = runMigrations({
    url: opts.url ?? scratchUrl,
    folder,
    apply: opts.apply ?? true,
    init: opts.init ?? false,
    log: (line) => lines.push(line),
  });
  return { promise, lines };
}

async function cli(args: string[], url: string) {
  const env = { ...process.env, DATABASE_URL: url };
  try {
    const { stdout, stderr } = await run(process.execPath, ["scripts/migrate.ts", ...args], { env });
    return { code: 0, output: stdout + stderr };
  } catch (error) {
    const e = error as { code: number; stdout: string; stderr: string };
    return { code: e.code, output: e.stdout + e.stderr };
  }
}

const repo = readRepoMigrations(REPO_MIGRATIONS);
const tag = (prefix: string) => repo.find((m) => m.tag.startsWith(prefix)) as RepoMigration;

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

describe("history check", () => {
  const rowsFor = (ms: RepoMigration[]) => ms.map((m, i) => ({ id: i + 1, hash: m.hash, created_at: String(m.when) }));

  it("an empty history leaves everything pending", () => {
    expect(checkHistory([], repo)).toEqual({ ok: true, applied: [], pending: repo });
  });

  it("refuses a journal whose when goes backwards", () => {
    const swapped = [repo[0], { ...repo[1], when: repo[0].when - 1 }];
    const result = checkHistory(rowsFor([repo[0]]), swapped);
    expect(result.ok).toBe(false);
  });
});

describe("connection rules (INV-10)", () => {
  it("refuses a Neon pooler host before connecting", async () => {
    const url = "postgres://u:p@ep-summer-morning-123-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require";
    expect(() => migrationUrl(url)).toThrow(MigrationError);
    const { promise } = runner(REPO_MIGRATIONS, { url });
    await expect(promise).rejects.toThrow(/pooled/);
  });

  it.each([
    ["require"],
    ["verify-ca"],
    ["prefer"],
    ["disable"],
    ["no-verify"],
    ["some-unknown-mode"],
  ])("upgrades sslmode=%s to verify-full off this machine", (mode) => {
    const url = migrationUrl(`postgres://u:p@ep-summer-morning-123.us-east-2.aws.neon.tech/neondb?sslmode=${mode}`);
    expect(new URL(url).searchParams.get("sslmode")).toBe("verify-full");
  });

  it("adds verify-full when sslmode is missing, and leaves local URLs alone", () => {
    expect(new URL(migrationUrl("postgres://u:p@db.example.org/x")).searchParams.get("sslmode")).toBe("verify-full");
    expect(migrationUrl("postgres://u:p@localhost:5432/x?sslmode=disable")).toBe("postgres://u:p@localhost:5432/x?sslmode=disable");
  });

  it("refuses --init on a remote host", async () => {
    const { promise } = runner(REPO_MIGRATIONS, { url: "postgres://u:p@db.example.org/x", init: true });
    await expect(promise).rejects.toThrow(/--init is for fresh local databases only/);
  });

  it("an empty DATABASE_URL fails", async () => {
    const result = await cli(["--check-only"], "");
    expect(result.code).toBe(1);
    expect(result.output).toContain("DATABASE_URL is not set");
  });

  it("redacts the URL, user and password", () => {
    const url = "postgres://someone:s3cr%40t@db.example.org/x";
    expect(redact(`failed for user "someone" with s3cr@t at ${url}`, url)).toBe('failed for user "***" with *** at ***');
  });
});

describe("CI wiring (.github/workflows/deploy-preview.yml)", () => {
  type Step = { name?: string; if?: string; run?: string; uses?: string; env?: Record<string, string> };
  type Job = { needs?: string | string[]; environment?: string; "timeout-minutes"?: number; env?: Record<string, string>; strategy?: { matrix: { part: number[] }; "fail-fast"?: boolean }; steps: Step[] };
  const workflow = parse(readFileSync(".github/workflows/deploy-preview.yml", "utf8")) as {
    concurrency: { "cancel-in-progress": boolean };
    jobs: Record<string, Job>;
  };
  const { migrate, deploy, test, check } = workflow.jobs;
  const needs = (job: Job) => [job.needs ?? []].flat();
  const hasSecret = (value: unknown) => JSON.stringify(value ?? {}).includes("NEON_MIGRATE_DATABASE_URL");

  it("runs migrate after check and test, and deploy only after migrate", () => {
    expect(needs(migrate)).toEqual(expect.arrayContaining(["check", "test"]));
    expect(needs(deploy)).toContain("migrate");
    expect(workflow.concurrency["cancel-in-progress"]).toBe(false);
  });

  it("checks types and lint, and runs every part of the tests", () => {
    expect(check.steps.map((s) => s.run)).toEqual(expect.arrayContaining(["npm run typecheck", "npm run lint"]));
    const parts = test.strategy?.matrix.part ?? [];
    expect(parts).toEqual(parts.map((_, i) => i + 1));
    expect(test.steps.map((s) => s.run)).toContain(`npm test -- --shard=\${{ matrix.part }}/${parts.length}`);
  });

  it("migrate runs in the preview environment, apply on, with a timeout", () => {
    expect(migrate.environment).toBe("preview");
    expect(migrate["timeout-minutes"]).toBe(10);
    expect(migrate.env?.MIGRATE_APPLY).toBe("true");
    expect(hasSecret(migrate.env)).toBe(false);
  });

  it("off main, it stops before any step that has the database URL", () => {
    const guard = migrate.steps.findIndex((s) => s.if === "github.ref != 'refs/heads/main'" && /exit 1/.test(s.run ?? ""));
    const firstWithUrl = migrate.steps.findIndex((s) => hasSecret(s));
    expect(guard).toBe(0);
    expect(firstWithUrl).toBeGreaterThan(guard);
  });

  it("only the migrate job has the Neon URL", () => {
    expect(hasSecret(check)).toBe(false);
    expect(hasSecret(test)).toBe(false);
    expect(hasSecret(deploy)).toBe(false);
  });

  it("runs the checked runner, check-only unless MIGRATE_APPLY is true", () => {
    const step = migrate.steps.find((s) => s.name === "Migrate") as Step;
    expect(step.run).toContain("npm run db:migrate -- --check-only");
    expect(step.run).toMatch(/MIGRATE_APPLY.*= "true"/);
    expect(step.run).not.toContain("--init");
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    expect(pkg.scripts["db:migrate"]).toBe("node scripts/migrate.ts");
  });

  it("no secret: the step fails naming NEON_MIGRATE_DATABASE_URL", async () => {
    const step = migrate.steps.find((s) => s.name === "Database secret present") as Step;
    const result = await run("bash", ["-e", "-c", step.run as string], { env: { ...process.env, DATABASE_URL: "" } }).then(
      (r) => ({ code: 0, output: r.stdout }),
      (e: { code: number; stdout: string }) => ({ code: e.code, output: e.stdout }),
    );
    expect(result.code).toBe(1);
    expect(result.output).toContain("NEON_MIGRATE_DATABASE_URL");
  });
});
