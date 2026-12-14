/** Local Postgres for tests, as the owner role (migrations, reset). Override with TEST_DATABASE_URL. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://hd:hd@localhost:5432/hiring_dashboard_test";
export const TEST_BASE_URL = "http://localhost:3000";

/** The app's own role (migration 0009_app_role). Test-only password, set by global-setup on the local cluster. */
export const TEST_APP_ROLE = "hiring_app";
export const TEST_APP_ROLE_PASSWORD = "hiring-app-test-only";

/** The same database as the app role: the app under test connects with this (INV-9). */
export const TEST_APP_DATABASE_URL = (() => {
  const url = new URL(TEST_DATABASE_URL);
  url.username = TEST_APP_ROLE;
  url.password = TEST_APP_ROLE_PASSWORD;
  return url.toString();
})();
