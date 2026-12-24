// Stories 22.5 and 22.6: migration 0081 on a database that already has a request in it. It adds; the only rows it touches are three places it turns off.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { TEST_DATABASE_URL } from "./test-env";

const SCRATCH = `${new URL(TEST_DATABASE_URL).pathname.slice(1)}_jobs_migration`;
const url = (() => {
  const u = new URL(TEST_DATABASE_URL);
  u.pathname = `/${SCRATCH}`;
  return u.toString();
})();
const before = mkdtempSync(path.join(tmpdir(), "jobs-migrations-"));

async function withPool<T>(connectionString: string, run: (pool: Pool) => Promise<T>) {
  const pool = new Pool({ connectionString, max: 1 });
  try {
    return await run(pool);
  } finally {
    await pool.end();
  }
}

afterAll(async () => {
  await withPool(TEST_DATABASE_URL, (p) => p.query(`DROP DATABASE IF EXISTS ${SCRATCH} WITH (FORCE)`));
  rmSync(before, { recursive: true, force: true });
});

describe("migration 0081", () => {
  it("only adds, and turns off the places no longer used", () => {
    const text = readFileSync("db/migrations/0081_communication_requests_and_jobs.sql", "utf8");
    const statements = text.split("--> statement-breakpoint").map((s) => s.replace(/^\s*--.*$/gm, "").trim());
    for (const s of statements) expect(s).toMatch(/^(CREATE TABLE|CREATE INDEX|ALTER TABLE "communication_(request|job|request_note)" ADD|UPDATE "communication_place" SET "in_use" = false WHERE)/);
  });

  it("leaves requests as they were, and three places off", async () => {
    cpSync("db/migrations", before, { recursive: true });
    const journal = path.join(before, "meta", "_journal.json");
    const parsed = JSON.parse(readFileSync(journal, "utf8")) as { entries: { idx: number; when: number }[] };
    expect(parsed.entries.find((e) => e.idx === 81)?.when).toBe(1800700000000);
    writeFileSync(journal, JSON.stringify({ ...parsed, entries: parsed.entries.filter((e) => e.idx < 81) }));
    await withPool(TEST_DATABASE_URL, async (p) => {
      await p.query(`DROP DATABASE IF EXISTS ${SCRATCH} WITH (FORCE)`);
      await p.query(`CREATE DATABASE ${SCRATCH}`);
    });
    await withPool(url, async (pool) => {
      await migrate(drizzle({ client: pool }), { migrationsFolder: before });
      await pool.query(`INSERT INTO "user" (id, name, email, app_role) VALUES ('0193e0a0-0000-7000-8000-0000000000c1', 'Sam Staff', 'sam@example.org', 'staff')`);
      await pool.query(`INSERT INTO communication_request (id, requested_by, what) VALUES ('0193e0a0-0000-7000-8000-0000000000c2', '0193e0a0-0000-7000-8000-0000000000c1', 'Game night')`);
      const read = () => pool.query("SELECT * FROM communication_request").then((r) => r.rows);
      const [was] = await read();
      await migrate(drizzle({ client: pool }), { migrationsFolder: "db/migrations" });
      expect(await read()).toEqual([{ ...was, answers: {}, waiting_on: null, deadlines: null }]);
      const off = await pool.query("SELECT name FROM communication_place WHERE NOT in_use ORDER BY position").then((r) => r.rows.map((x) => x.name));
      expect(off).toEqual(["Website", "Church Center", "Print"]);
    });
  });
});
