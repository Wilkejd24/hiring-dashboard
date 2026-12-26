// Shared setup for the migration runner tests.

import { execFile } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Client } from "pg";
import { readRepoMigrations, runMigrations, type RepoMigration } from "@/data/platform/migrations";
import { TEST_DATABASE_URL } from "./test-env";
import { dropDatabase } from "./scratch-database";

export const run = promisify(execFile);
export const REPO_MIGRATIONS = "db/migrations";
export const TEMPLATE_DB = "hiring_dashboard_migrate_template";
export const SCRATCH_DB = "hiring_dashboard_migrate_scratch";
/** How many migrations the repo holds, so these tests need no edit when one is added. */
export const REPO_COUNT: number = JSON.parse(readFileSync(join(REPO_MIGRATIONS, "meta", "_journal.json"), "utf8")).entries.length;
// A role with a distinctive name and password, to prove the CLI never prints them.
export const PROBE_USER = "mig_probe_q7x";
export const PROBE_PASSWORD = "Pr0be-pw-Zk93";

export function urlFor(database: string, user?: { name: string; password: string }): string {
  const url = new URL(TEST_DATABASE_URL);
  url.pathname = `/${database}`;
  if (user) {
    url.username = user.name;
    url.password = user.password;
  }
  return url.toString();
}

export const scratchUrl = urlFor(SCRATCH_DB);
export const probeUrl = urlFor(SCRATCH_DB, { name: PROBE_USER, password: PROBE_PASSWORD });

export async function withClient<T>(url: string, fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export const admin = <T>(fn: (client: Client) => Promise<T>) => withClient(TEST_DATABASE_URL, fn);
export const scratch = <T>(fn: (client: Client) => Promise<T>) => withClient(scratchUrl, fn);

export async function recreate(database: string, template?: string) {
  await admin(async (c) => {
    await dropDatabase(c, database);
    await c.query(`CREATE DATABASE ${database}${template ? ` TEMPLATE ${template}` : ""} OWNER ${PROBE_USER}`);
  });
}

export type State = { rows: { id: number; hash: string; created_at: string }[]; tables: string[] };

export async function state(): Promise<State> {
  return scratch(async (c) => {
    const schema = await c.query("SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS exists");
    const rows = schema.rows[0].exists
      ? (await c.query("SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id")).rows
      : [];
    const tables = (
      await c.query("SELECT table_schema || '.' || table_name AS t FROM information_schema.tables WHERE table_schema IN ('public', 'drizzle') ORDER BY 1")
    ).rows.map((r) => r.t as string);
    return { rows, tables };
  });
}

/** A copy of the repo migrations, optionally with one extra fixture migration. */
export function fixtureFolder(extraSql?: string): string {
  const dir = mkdtempSync(join(tmpdir(), "hd-migrations-"));
  cpSync(REPO_MIGRATIONS, dir, { recursive: true });
  if (extraSql !== undefined) {
    const journalPath = join(dir, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf8"));
    const last = journal.entries[journal.entries.length - 1];
    journal.entries.push({ idx: last.idx + 1, version: "7", when: last.when + 1000, tag: "9999_fixture", breakpoints: true });
    writeFileSync(journalPath, JSON.stringify(journal, null, 2));
    writeFileSync(join(dir, "9999_fixture.sql"), extraSql);
  }
  folders.push(dir);
  return dir;
}
export const folders: string[] = [];

export function runner(folder: string, opts: { apply?: boolean; init?: boolean; url?: string } = {}) {
  const lines: string[] = [];
  const promise = runMigrations({
    url: opts.url ?? scratchUrl,
    folder,
    apply: opts.apply ?? true,
    init: opts.init ?? false,
    log: (line) => lines.push(line),
  });
  return { promise, lines };
}

export async function cli(args: string[], url: string) {
  const env = { ...process.env, DATABASE_URL: url };
  try {
    const { stdout, stderr } = await run(process.execPath, ["scripts/migrate.ts", ...args], { env });
    return { code: 0, output: stdout + stderr };
  } catch (error) {
    const e = error as { code: number; stdout: string; stderr: string };
    return { code: e.code, output: e.stdout + e.stderr };
  }
}

export const repo = readRepoMigrations(REPO_MIGRATIONS);
export const tag = (prefix: string) => repo.find((m) => m.tag.startsWith(prefix)) as RepoMigration;
