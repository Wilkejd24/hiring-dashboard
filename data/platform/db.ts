import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import * as schema from "@/data/core/schema";
import { connectionStringFor } from "./connection";
import { corkWrites } from "./cork";
import { countRead, timeQueries } from "./db-timing";

/** The database adapter (AD-11). Only `data/platform/` talks to Postgres. */
export type Db = NodePgDatabase<typeof schema>;

/** An open transaction on the database. Domain operations take one of these. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Reads that do not depend on each other; the answers come back in the order given. */
export type ReadTogether = <const R extends readonly ((on: Tx) => unknown)[]>(...reads: R) => Promise<{ -readonly [K in keyof R]: Awaited<ReturnType<R[K]>> }>;

/** The reads one after another on the transaction's own connection. */
export function inTurn(tx: Tx): ReadTogether {
  return async (...reads) => {
    const answers: unknown[] = [];
    for (const read of reads) answers.push(await read(tx));
    return answers as never;
  };
}

/**
 * Perf: a way for a transaction to read at once. A transaction is one connection, so its queries wait for each other, a
 * round trip each. A plain SELECT sees the same rows from any connection (READ COMMITTED takes a new snapshot per
 * statement), so independent ones go to other connections of the pool. **Only SELECTs that need no lock and nothing
 * this transaction has written**: writes, locks and the audit event stay on `tx`.
 *
 * Needs Hyperdrive query caching off (as it is): these reads run outside a transaction, and permissions are among them.
 *
 * A read takes another connection only when the pool can give one at once; otherwise it takes its turn on `tx`. So
 * nothing here ever waits for the pool: a transaction holding a row lock others are queued on still finishes.
 */
export function readsBeside(db: Db, tx: Tx): ReadTogether {
  const pool = (db as { $client?: unknown }).$client;
  if (!(pool instanceof Pool)) return inTurn(tx);
  let turns: Promise<unknown> = Promise.resolve(); // one query at a time on `tx`
  const one = async (read: (on: Tx) => unknown): Promise<unknown> => {
    // Checked and asked for with nothing in between, so the answer still holds.
    if (pool.idleCount > pool.waitingCount || pool.totalCount < pool.options.max) {
      // A spare connection that will not open costs this read its head start, not the page.
      const client = await pool.connect().catch(() => null);
      if (client) try {
        countRead(pool, "beside"); // TEMPORARY: db-timing.ts
        // No `schema`: these are `select` reads, and describing the whole schema again costs CPU on every connection.
        return await read(drizzle({ client }) as unknown as Tx);
      } finally {
        client.release();
      }
    }
    countRead(pool, "turn"); // TEMPORARY: db-timing.ts
    const turn = turns.then(() => read(tx));
    turns = turn.catch(() => {});
    return turn;
  };
  return async (...reads) => {
    // All are waited for, so none is still running when a failure is reported.
    const done = await Promise.allSettled(reads.map(one));
    const failed = done.find((d) => d.status === "rejected");
    if (failed) throw failed.reason;
    return done.map((d) => (d as PromiseFulfilledResult<unknown>).value) as never;
  };
}

export function createDb(config: PoolConfig): { db: Db; pool: Pool } {
  const pool = new Pool(config);
  return { db: drizzle({ client: pool, schema }), pool };
}

type Hyperdrive = { connectionString: string };

function hyperdriveContext(): { hyperdrive: Hyperdrive; ctx: object } | null {
  try {
    const { env, ctx } = getCloudflareContext();
    const hyperdrive = (env as { HYPERDRIVE?: Hyperdrive }).HYPERDRIVE;
    return hyperdrive ? { hyperdrive, ctx } : null;
  } catch {
    return null; // Not running inside a Cloudflare request (local Node, tests).
  }
}

// One pool per Worker request: Workers cannot share sockets across requests.
// Hyperdrive pools the real connections and encrypts the hop to Neon.
//
// The pool keeps its clients for the rest of the request and never ends them (no `maxUses`, no idle timeout): the
// Workers runtime closes the sockets when the request ends, as Cloudflare's Hyperdrive guidance says. Ending a client
// after each use (the old `maxUses: 1`) closed its socket under pg-cloudflare's pending read; that read then failed
// after pg had removed its listeners, and every closed connection logged `unhandledRejection: TypeError` ("This socket
// has been closed", ~1,400 a day). Reuse also saves a connection setup per query or transaction after the first.
export const REQUEST_POOL: PoolConfig = { max: 10, idleTimeoutMillis: 0 };
const perRequest = new WeakMap<object, Db>();

const globalForDb = globalThis as typeof globalThis & {
  __hiringDashboardDb?: { url: string; db: Db };
};

/** Returns the database for the current request. */
export function getDb(): Db {
  const cf = hyperdriveContext();
  if (cf) {
    let db = perRequest.get(cf.ctx);
    if (!db) {
      const made = createDb({ ...REQUEST_POOL, connectionString: cf.hyperdrive.connectionString });
      timeQueries(made.pool, cf.ctx); // TEMPORARY: data/platform/db-timing.ts
      made.pool.on("connect", (client) => corkWrites((client as unknown as { connection: { stream: Parameters<typeof corkWrites>[0] } }).connection.stream));
      db = made.db;
      perRequest.set(cf.ctx, db);
    }
    return db;
  }

  const url = process.env.DATABASE_URL ?? "";
  const cached = globalForDb.__hiringDashboardDb;
  if (cached && cached.url === url) return cached.db;
  const { db } = createDb({ connectionString: connectionStringFor(url), max: 5 });
  globalForDb.__hiringDashboardDb = { url, db };
  return db;
}
