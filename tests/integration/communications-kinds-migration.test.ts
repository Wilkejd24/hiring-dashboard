// Story 22.16: migration 0099 on tables that already have rows. It only widens two checks.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, describe, expect, it } from "vitest";
import { dropDatabase, withPool } from "./scratch-database";
import { TEST_DATABASE_URL } from "./test-env";

const SCRATCH = `${new URL(TEST_DATABASE_URL).pathname.slice(1)}_kinds_migration`;
const url = (() => {
  const u = new URL(TEST_DATABASE_URL);
  u.pathname = `/${SCRATCH}`;
  return u.toString();
})();
const before = mkdtempSync(path.join(tmpdir(), "kinds-migrations-"));

afterAll(async () => {
  await withPool(TEST_DATABASE_URL, (p) => dropDatabase(p, SCRATCH));
  rmSync(before, { recursive: true, force: true });
});

const id = (n: number) => `0193e0a0-0000-7000-8000-0000000000${n}`;

describe("migration 0099", () => {
  it("only replaces the two checks", () => {
    const statements = readFileSync("db/migrations/0099_kinds_of_request.sql", "utf8").split("--> statement-breakpoint").map((s) => s.trim());
    for (const s of statements) expect(s).toMatch(/^ALTER TABLE "communication_(job|attachment)" (DROP|ADD) CONSTRAINT "communication_(job_kind|attachment_spot)_allowed"/);
  });

  it("keeps every row, takes the new kinds and the new spot, and still refuses others", async () => {
    cpSync("db/migrations", before, { recursive: true });
    const journal = path.join(before, "meta", "_journal.json");
    const parsed = JSON.parse(readFileSync(journal, "utf8")) as { entries: { idx: number }[] };
    writeFileSync(journal, JSON.stringify({ ...parsed, entries: parsed.entries.filter((e) => e.idx < 99) }));
    await withPool(TEST_DATABASE_URL, async (p) => {
      await dropDatabase(p, SCRATCH);
      await p.query(`CREATE DATABASE ${SCRATCH}`);
    });
    await withPool(url, async (pool) => {
      await migrate(drizzle({ client: pool }), { migrationsFolder: before });
      await pool.query(`INSERT INTO "user" (id, name, email, app_role) VALUES ('${id(11)}', 'Sam Staff', 'sam@example.org', 'staff')`);
      await pool.query(`INSERT INTO communication_request (id, requested_by, what) VALUES ('${id(12)}', '${id(11)}', 'Game night')`);
      const job = (n: number, kind: string) => pool.query(`INSERT INTO communication_job (id, request_id, kind, owner_id) VALUES ('${id(n)}', '${id(12)}', '${kind}', '${id(11)}')`);
      const link = (n: number, spot: string) => pool.query(`INSERT INTO communication_attachment (id, request_id, spot, link, added_by) VALUES ('${id(n)}', '${id(12)}', '${spot}', 'https://example.org/a', '${id(11)}')`);
      for (const [n, kind] of [[21, "design"], [22, "signup"], [23, "video"], [24, "other"]] as const) await job(n, kind);
      await link(31, "inspiration");
      await link(32, "extra");
      await expect(job(25, "print")).rejects.toThrow(/communication_job_kind_allowed/);
      const read = async () => ({
        jobs: (await pool.query("SELECT * FROM communication_job ORDER BY id")).rows,
        attachments: (await pool.query("SELECT * FROM communication_attachment ORDER BY id")).rows,
        requests: (await pool.query("SELECT * FROM communication_request")).rows,
      });
      const was = await read();
      await migrate(drizzle({ client: pool }), { migrationsFolder: "db/migrations" });
      expect(await read()).toEqual(was);
      for (const [n, kind] of [[25, "print"], [26, "web"], [27, "event"]] as const) await job(n, kind);
      await link(33, "print");
      await expect(job(28, "meeting")).rejects.toThrow(/communication_job_kind_allowed/);
      await expect(link(34, "other")).rejects.toThrow(/communication_attachment_spot_allowed/);
    });
  });
});
