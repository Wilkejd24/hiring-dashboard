import { rm } from "node:fs/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE, E2E_FILE_STORE_DIR } from "../../playwright.config";

/** An empty, migrated database: the first link request creates the admin. */
export default async function globalSetup() {
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    await pool.query("DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;");
    await migrate(drizzle({ client: pool }), { migrationsFolder: "db/migrations" });
  } finally {
    await pool.end();
  }
  await rm(E2E_EMAIL_FILE, { force: true });
  await rm(E2E_FILE_STORE_DIR, { recursive: true, force: true });
}
