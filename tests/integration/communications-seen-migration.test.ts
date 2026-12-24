// Story 22.3: migration 0079 on a database that already has requests in it. It only adds one column.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { TEST_DATABASE_URL } from "./test-env";

const SCRATCH = `${new URL(TEST_DATABASE_URL).pathname.slice(1)}_seen_migration`;
const url = (() => {
  const u = new URL(TEST_DATABASE_URL);
  u.pathname = `/${SCRATCH}`;
  return u.toString();
})();
const before = mkdtempSync(path.join(tmpdir(), "seen-migrations-"));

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

describe("migration 0079", () => {
  it("is one new column", () => {
    const text = readFileSync("db/migrations/0079_communication_answer_seen.sql", "utf8").trim();
    expect(text).toBe('ALTER TABLE "communication_request" ADD COLUMN "answer_seen_at" timestamp with time zone;');
  });

  it("leaves requests as they were, not seen", async () => {
    cpSync("db/migrations", before, { recursive: true });
    const journal = path.join(before, "meta", "_journal.json");
    const parsed = JSON.parse(readFileSync(journal, "utf8")) as { entries: { idx: number; when: number }[] };
    expect(parsed.entries.find((e) => e.idx === 79)?.when).toBe(1800500000000);
    writeFileSync(journal, JSON.stringify({ ...parsed, entries: parsed.entries.filter((e) => e.idx < 79) }));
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
      // Later migrations add columns of their own.
      expect(await read()).toMatchObject([{ ...was, answer_seen_at: null }]);
    });
  });
});
