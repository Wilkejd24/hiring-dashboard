import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { TEST_APP_ROLE, TEST_APP_ROLE_PASSWORD, TEST_DATABASE_URL } from "./test-env";

/**
 * Brings the test database to the latest migration, from a clean schema, as
 * the owner role. Then lets the app role (created NOLOGIN by migration
 * 0009_app_role) sign in with a test-only password, so the suite runs the app
 * as `hiring_app`. Local cluster only: never run against a deployed database.
 */
export default async function setup() {
  const pool = new Pool({ connectionString: TEST_DATABASE_URL });
  try {
    await pool.query("DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA IF EXISTS starters CASCADE; CREATE SCHEMA public;");
    await migrate(drizzle({ client: pool }), { migrationsFolder: "db/migrations" });
    // The places as the migrations leave them, for `resetDatabase` to put back: nothing else has them written down.
    await pool.query("CREATE SCHEMA starters; CREATE TABLE starters.communication_place AS TABLE public.communication_place; CREATE TABLE starters.communication_level AS TABLE public.communication_level;");
    await pool.query(`ALTER ROLE ${TEST_APP_ROLE} WITH LOGIN PASSWORD '${TEST_APP_ROLE_PASSWORD}'`);
  } finally {
    await pool.end();
  }
}
