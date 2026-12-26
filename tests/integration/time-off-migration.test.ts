// Story 24.5: migration 0093 on a database that already has a backup saved.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { TEST_DATABASE_URL } from "./test-env";

const SCRATCH = `${new URL(TEST_DATABASE_URL).pathname.slice(1)}_approver_migration`;
const url = (() => {
  const u = new URL(TEST_DATABASE_URL);
  u.pathname = `/${SCRATCH}`;
  return u.toString();
})();
const before = mkdtempSync(path.join(tmpdir(), "approver-migrations-"));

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

const AVERY = "0193e0a0-0000-7000-8000-0000000000d1";
const MARLOW = "0193e0a0-0000-7000-8000-0000000000d2";

describe("migration 0093", () => {
  it("keeps the saved setting, and lets the backup be empty", async () => {
    cpSync("db/migrations", before, { recursive: true });
    const journal = path.join(before, "meta", "_journal.json");
    const parsed = JSON.parse(readFileSync(journal, "utf8")) as { entries: { idx: number }[] };
    writeFileSync(journal, JSON.stringify({ ...parsed, entries: parsed.entries.filter((e) => e.idx < 93) }));
    await withPool(TEST_DATABASE_URL, async (p) => {
      await p.query(`DROP DATABASE IF EXISTS ${SCRATCH} WITH (FORCE)`);
      await p.query(`CREATE DATABASE ${SCRATCH}`);
    });
    await withPool(url, async (pool) => {
      await migrate(drizzle({ client: pool }), { migrationsFolder: before });
      await pool.query(`INSERT INTO "user" (id, name, email, app_role) VALUES ($1, 'Avery Lane', 'avery@example.org', 'admin'), ($2, 'Marlow Finch', 'marlow@example.org', 'staff')`, [AVERY, MARLOW]);
      await pool.query("INSERT INTO time_off_settings (id, approver_id, backup_id) VALUES (1, $1, $2)", [AVERY, MARLOW]);
      await expect(pool.query("UPDATE time_off_settings SET backup_id = NULL")).rejects.toThrow();
      await migrate(drizzle({ client: pool }), { migrationsFolder: "db/migrations" });
      const read = () => pool.query("SELECT approver_id, backup_id FROM time_off_settings").then((r) => r.rows);
      // The version before still reads it while the release goes out.
      expect(await read()).toEqual([{ approver_id: AVERY, backup_id: MARLOW }]);
      await pool.query("UPDATE time_off_settings SET backup_id = NULL");
      expect(await read()).toEqual([{ approver_id: AVERY, backup_id: null }]);
    });
  });
});
