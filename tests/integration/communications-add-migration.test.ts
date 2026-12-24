// Story 22.11: migration 0089 on a database that already has things on the plan. It only loosens what an item must have.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { TEST_DATABASE_URL } from "./test-env";

const SCRATCH = `${new URL(TEST_DATABASE_URL).pathname.slice(1)}_added_migration`;
const url = (() => {
  const u = new URL(TEST_DATABASE_URL);
  u.pathname = `/${SCRATCH}`;
  return u.toString();
})();
const before = mkdtempSync(path.join(tmpdir(), "added-migrations-"));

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

describe("migration 0089", () => {
  it("leaves items as they were, and lets one have no level and no date", async () => {
    cpSync("db/migrations", before, { recursive: true });
    const journal = path.join(before, "meta", "_journal.json");
    const parsed = JSON.parse(readFileSync(journal, "utf8")) as { entries: { idx: number; when: number }[] };
    expect(parsed.entries.find((e) => e.idx === 89)?.when).toBe(1801500000000);
    writeFileSync(journal, JSON.stringify({ ...parsed, entries: parsed.entries.filter((e) => e.idx < 89) }));
    await withPool(TEST_DATABASE_URL, async (p) => {
      await p.query(`DROP DATABASE IF EXISTS ${SCRATCH} WITH (FORCE)`);
      await p.query(`CREATE DATABASE ${SCRATCH}`);
    });
    await withPool(url, async (pool) => {
      await migrate(drizzle({ client: pool }), { migrationsFolder: before });
      const who = "0193e0a0-0000-7000-8000-0000000000c1";
      await pool.query(`INSERT INTO "user" (id, name, email, app_role) VALUES ('${who}', 'Sam Staff', 'sam@example.org', 'staff')`);
      const put = (n: number, columns: string, values: string) => pool.query(`INSERT INTO communication_item (id, title, owner_id, created_by, dated_on, ${columns}) VALUES ('0193e0a0-0000-7000-8000-0000000000d${n}', 'Game night', '${who}', '${who}', '2026-12-24', ${values})`);
      await put(1, "level, event_date, event_time", "2, '2027-01-15', '7 pm'");
      await put(2, "level, ongoing_start, ongoing_weeks", "3, '2027-01-04', 4");
      const read = () => pool.query("SELECT * FROM communication_item ORDER BY id").then((r) => r.rows);
      const was = await read();
      await expect(put(3, "level", "null")).rejects.toThrow();
      await migrate(drizzle({ client: pool }), { migrationsFolder: "db/migrations" });
      expect(await read()).toMatchObject(was);
      await put(3, "level", "null");
      await put(4, "level, event_date, planning_center_event_id", "null, '2027-01-15', '1'");
      await put(5, "level, event_date, planning_center_event_id", "null, '2027-01-15', '1'");
      // One with a level still needs its date or its weeks.
      await expect(put(6, "level", "2")).rejects.toThrow(/communication_item_when/);
      await expect(put(7, "level, event_date", "6, '2027-01-15'")).rejects.toThrow(/communication_item_level_range/);
    });
  });
});
