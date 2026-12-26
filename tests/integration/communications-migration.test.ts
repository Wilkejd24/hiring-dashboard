// Story 22.1: migration 0078 on an empty database and on one with people in it. It only adds.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TEST_DATABASE_URL } from "./test-env";

const SCRATCH = "hiring_dashboard_communications_migration";
const url = (() => {
  const u = new URL(TEST_DATABASE_URL);
  u.pathname = `/${SCRATCH}`;
  return u.toString();
})();

let before: string;

beforeAll(() => {
  // The migrations as they stood before 0078.
  before = mkdtempSync(path.join(tmpdir(), "communications-migrations-"));
  cpSync("db/migrations", before, { recursive: true });
  const journal = path.join(before, "meta", "_journal.json");
  const parsed = JSON.parse(readFileSync(journal, "utf8")) as { entries: { idx: number }[] };
  writeFileSync(journal, JSON.stringify({ ...parsed, entries: parsed.entries.filter((e) => e.idx < 78) }));
});

async function withPool<T>(connectionString: string, run: (pool: Pool) => Promise<T>) {
  const pool = new Pool({ connectionString, max: 1 });
  try {
    return await run(pool);
  } finally {
    await pool.end();
  }
}

const recreate = () =>
  withPool(TEST_DATABASE_URL, async (p) => {
    await p.query(`DROP DATABASE IF EXISTS ${SCRATCH} WITH (FORCE)`);
    await p.query(`CREATE DATABASE ${SCRATCH}`);
  });

afterAll(async () => {
  await withPool(TEST_DATABASE_URL, (p) => p.query(`DROP DATABASE IF EXISTS ${SCRATCH} WITH (FORCE)`));
  rmSync(before, { recursive: true, force: true });
});

describe("migration 0078", () => {
  it("only adds", () => {
    const text = readFileSync("db/migrations/0078_communications.sql", "utf8").replace(/^--(?!>).*$/gm, "");
    expect(text).not.toMatch(/\b(DROP|TRUNCATE|DELETE FROM|UPDATE "|RENAME|ALTER COLUMN)\b/);
  });

  it("applies to an empty database", async () => {
    await recreate();
    await withPool(url, async (pool) => {
      await migrate(drizzle({ client: pool }), { migrationsFolder: "db/migrations" });
      const tables = await pool.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'communication%'");
      // Eight of its own, two of 0081, one of 0084 and one of 0092.
      expect(tables.rows[0].n).toBe(12);
      // The app's own role reaches the new tables.
      const rights = await pool.query("SELECT has_table_privilege('hiring_app', 'communication_settings', 'SELECT, INSERT, UPDATE, DELETE') AS ok");
      expect(rights.rows[0].ok).toBe(true);
    });
  });

  it("applies to a filled database, leaving its people as they were and communications access off", async () => {
    await recreate();
    await withPool(url, async (pool) => {
      await migrate(drizzle({ client: pool }), { migrationsFolder: before });
      await pool.query(`INSERT INTO "user" (id, name, email, app_role) VALUES
        ('0193e0a0-0000-7000-8000-0000000000b1', 'Ada Admin', 'admin@example.org', 'admin'),
        ('0193e0a0-0000-7000-8000-0000000000b2', 'Sam Staff', 'sam@example.org', 'staff')`);
      const people = () => pool.query('SELECT id, name, email, app_role, active, created_at, updated_at FROM "user" ORDER BY id').then((r) => r.rows);
      const was = await people();
      await migrate(drizzle({ client: pool }), { migrationsFolder: "db/migrations" });
      expect(await people()).toEqual(was);
      const access = await pool.query('SELECT DISTINCT communications_access FROM "user"');
      expect(access.rows).toEqual([{ communications_access: false }]);
      expect((await pool.query("SELECT count(*)::int AS n FROM communication_settings")).rows[0].n).toBe(0);
      expect((await pool.query("SELECT count(*)::int AS n FROM communication_place")).rows[0].n).toBe(9);
    });
  });
});
