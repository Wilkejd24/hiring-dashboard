/** Local Postgres for tests. Override with TEST_DATABASE_URL. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://hd:hd@localhost:5432/hiring_dashboard_test";
export const TEST_BASE_URL = "http://localhost:3000";
