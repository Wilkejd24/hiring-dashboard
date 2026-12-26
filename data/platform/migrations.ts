import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

// The checked migration runner (story 6.2, INV-10). Drizzle's own migrator
// compares only the newest row's `created_at` with each journal `when`, so it
// cannot see a duplicate, a gap or an edited file. This module checks the whole
// history against the repo journal first, then lets drizzle apply what is pending.
//
// This file is run by plain `node` (type stripping) from scripts/migrate.ts:
// keep it free of path aliases, enums and other non-erasable TypeScript.

/** One migration from the repo: its journal tag, `when` and file hash. */
export type RepoMigration = { tag: string; when: number; hash: string };

/** One row of `drizzle.__drizzle_migrations`. */
export type HistoryRow = { id: number; hash: string; created_at: number | string | null };

export type HistoryCheck =
  | { ok: true; applied: RepoMigration[]; pending: RepoMigration[] }
  | { ok: false; errors: string[] };

/** A refusal or failed check. The message is safe to print (no URL, user or password). */
export class MigrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MigrationError";
  }
}

/** Reads the journal tags and drizzle's view of each migration file (hash = sha256 of the file text). */
export function readRepoMigrations(folder: string): RepoMigration[] {
  const journal = JSON.parse(readFileSync(join(folder, "meta", "_journal.json"), "utf8")) as {
    entries: { tag: string; when: number }[];
  };
  const files = readMigrationFiles({ migrationsFolder: folder });
  return journal.entries.map((entry, i) => ({ tag: entry.tag, when: entry.when, hash: files[i].hash }));
}

/**
 * Checks the database history (rows in id order) against the repo journal.
 * Each row must match exactly one journal entry on hash and `created_at == when`;
 * no entry may be matched twice; the matched entries must be a prefix of the journal.
 * Ids may skip (a deleted row leaves a hole). Pending is the rest of the journal.
 */
export function checkHistory(rows: HistoryRow[], migrations: RepoMigration[]): HistoryCheck {
  const errors: string[] = [];

  for (let i = 1; i < migrations.length; i++) {
    if (migrations[i].when <= migrations[i - 1].when) {
      errors.push(`Journal entry ${migrations[i].tag} has a "when" that is not after ${migrations[i - 1].tag}.`);
    }
  }

  const sorted = [...rows].sort((a, b) => Number(a.id) - Number(b.id));
  const matchedBy = new Map<number, number>(); // journal index -> row id
  let lastIndex = -1;
  for (const row of sorted) {
    const createdAt = row.created_at === null ? null : Number(row.created_at);
    const index = migrations.findIndex((m) => m.hash === row.hash && m.when === createdAt);
    if (index === -1) {
      const sameWhen = migrations.find((m) => m.when === createdAt);
      const sameHash = migrations.find((m) => m.hash === row.hash);
      if (sameWhen) {
        errors.push(`Row id ${row.id}: hash differs from ${sameWhen.tag}.sql (the file was edited after it was applied).`);
      } else if (sameHash) {
        errors.push(`Row id ${row.id}: created_at ${createdAt} differs from the journal "when" of ${sameHash.tag}.`);
      } else {
        errors.push(`Row id ${row.id}: unknown migration (its hash and created_at match no journal entry).`);
      }
      continue;
    }
    const tag = migrations[index].tag;
    const earlier = matchedBy.get(index);
    if (earlier !== undefined) {
      errors.push(`Row id ${row.id}: duplicate of ${tag} (already applied as row id ${earlier}).`);
      continue;
    }
    if (index < lastIndex) {
      errors.push(`Row id ${row.id}: ${tag} was recorded after a later migration.`);
    }
    matchedBy.set(index, row.id);
    lastIndex = Math.max(lastIndex, index);
  }

  for (let i = 0; i < lastIndex; i++) {
    if (!matchedBy.has(i)) {
      errors.push(`Gap: ${migrations[i].tag} is not in the database history, but later migrations are.`);
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, applied: migrations.slice(0, lastIndex + 1), pending: migrations.slice(lastIndex + 1) };
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** True for a database on this machine. */
export function isLocalUrl(url: string): boolean {
  return LOCAL_HOSTS.has(new URL(url).hostname);
}

/**
 * The connection string the runner uses (INV-10). Refuses Neon pooler hosts
 * (migrations need a direct connection: advisory locks and DDL). Off this
 * machine, any `sslmode` other than `verify-full` (`require`, `no-verify` and
 * unknown modes included) becomes `verify-full`. Local URLs are left alone.
 */
export function migrationUrl(url: string): string {
  if (!url) throw new MigrationError("DATABASE_URL is not set.");
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new MigrationError("DATABASE_URL is not a valid connection URL.");
  }
  if (LOCAL_HOSTS.has(parsed.hostname)) return url;
  if (parsed.hostname.split(".")[0].endsWith("-pooler")) {
    throw new MigrationError("Refusing a pooled (-pooler) host: use the direct, non-pooled connection string.");
  }
  parsed.searchParams.set("sslmode", "verify-full");
  return parsed.toString();
}

/** `<db> on <host>`: what the runner may say about the target. */
export function describeTarget(url: string): string {
  const parsed = new URL(url);
  const db = decodeURIComponent(parsed.pathname.replace(/^\//, "")) || "(default)";
  return `${db} on ${parsed.hostname}`;
}

/** Removes the URL, user and password from a message before it is printed. */
export function redact(text: string, url: string): string {
  let out = text;
  let secrets: string[] = [url];
  try {
    const parsed = new URL(url);
    secrets = [url, parsed.password, decodeURIComponent(parsed.password), parsed.username, decodeURIComponent(parsed.username)];
  } catch {
    // Not a URL: only the raw string is known.
  }
  for (const secret of secrets.filter((s) => s.length > 0).sort((a, b) => b.length - a.length)) {
    out = out.split(secret).join("***");
  }
  return out;
}

export type RunOptions = {
  url: string;
  folder: string;
  /** Apply pending migrations. When false, pending migrations fail the run. */
  apply: boolean;
  /** Allow a database without `drizzle.__drizzle_migrations` (fresh local databases only). */
  init: boolean;
  log: (line: string) => void;
};

export type RunResult = { applied: RepoMigration[]; appliedNow: RepoMigration[] };

const LOCK_KEY = "hiring-dashboard:migrations";

function list(migrations: RepoMigration[]): string {
  return migrations.map((m) => m.tag).join(", ");
}

/**
 * Checks the database history, prints applied and pending, applies pending
 * migrations with drizzle's `migrate()` (one transaction) when `apply` is on,
 * then checks again. One connection, under an advisory lock. Throws
 * MigrationError on any refusal or failed check; writes nothing in that case.
 */
export async function runMigrations(options: RunOptions): Promise<RunResult> {
  const { folder, apply, init, log } = options;
  const url = migrationUrl(options.url);
  if (init && !isLocalUrl(url)) throw new MigrationError("--init is for fresh local databases only.");
  const migrations = readRepoMigrations(folder);

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  let locked = false;
  try {
    await client.query("SET lock_timeout = '10s'");
    await client.query("SET statement_timeout = '5min'");
    await client.query("SELECT pg_advisory_lock(hashtext($1))", [LOCK_KEY]);
    locked = true;

    const readHistory = async (): Promise<HistoryRow[] | null> => {
      const exists = await client.query<{ exists: boolean }>(
        "SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS exists",
      );
      if (!exists.rows[0].exists) return null;
      const result = await client.query<HistoryRow>(
        "SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id",
      );
      return result.rows;
    };

    const rows = await readHistory();
    if (rows === null && !init) {
      throw new MigrationError(
        "drizzle.__drizzle_migrations does not exist. Nothing was created. --init is for fresh local databases only; " +
          'for a new remote database, see README "Deploy the preview", step 2.',
      );
    }
    const before = checkHistory(rows ?? [], migrations);
    if (!before.ok) throw new MigrationError(["History check failed; nothing was changed.", ...before.errors].join("\n"));

    log(`Applied (${before.applied.length}): ${before.applied.length ? list(before.applied) : "none"}`);
    log(before.pending.length ? `Pending (${before.pending.length}): ${list(before.pending)}` : "Pending: nothing pending");

    if (before.pending.length === 0) return { applied: before.applied, appliedNow: [] };
    if (!apply) throw new MigrationError(`${before.pending.length} migration(s) pending while apply is off; nothing was changed.`);

    log(`Applying ${before.pending.length} migration(s) in one transaction...`);
    await migrate(drizzle({ client }), { migrationsFolder: folder });

    const after = checkHistory((await readHistory()) ?? [], migrations);
    if (!after.ok) throw new MigrationError(["History check after applying failed.", ...after.errors].join("\n"));
    if (after.pending.length > 0) {
      throw new MigrationError(`Still pending after applying: ${list(after.pending)}.`);
    }
    log(`After: applied (${after.applied.length}), nothing pending`);
    return { applied: after.applied, appliedNow: before.pending };
  } finally {
    if (locked) {
      // A dropped connection makes this fail too; keep the original error.
      await client.query("SELECT pg_advisory_unlock(hashtext($1))", [LOCK_KEY]).catch(() => undefined);
    }
    await client.end().catch(() => undefined);
  }
}
