/** For tests that build a database of their own beside the test database, such as the migration tests. */
import { Pool } from "pg";

/** One connection to the given database, closed when `run` is done. */
export async function withPool<T>(connectionString: string, run: (pool: Pool) => Promise<T>) {
  const pool = new Pool({ connectionString, max: 1 });
  try {
    return await run(pool);
  } finally {
    await pool.end();
  }
}

/**
 * Drops a scratch database, ending whatever is connected to it. Postgres refuses while it is tidying that database
 * itself (its own worker can't be ended by us), so that one refusal is tried again for a few seconds.
 */
export async function dropDatabase(client: { query: (sql: string) => Promise<unknown> }, name: string) {
  const until = Date.now() + 5_000;
  for (;;) {
    try {
      await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      return;
    } catch (error) {
      if (!(error instanceof Error && error.message.includes("permission denied to terminate process")) || Date.now() >= until) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}
