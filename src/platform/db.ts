import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import * as schema from "@/src/core/schema";
import { connectionStringFor } from "./connection";

/** The database adapter (AD-11). Only `src/platform/` talks to Postgres. */
export type Db = NodePgDatabase<typeof schema>;

/** An open transaction on the database. Domain operations take one of these. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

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

// One client per Worker request: Workers cannot share sockets across requests.
// Hyperdrive pools the real connections and encrypts the hop to Neon.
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
      db = createDb({ connectionString: cf.hyperdrive.connectionString, maxUses: 1 }).db;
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
