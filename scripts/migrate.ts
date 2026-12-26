// `npm run db:migrate`: the checked migration runner (story 6.2).
// Reads DATABASE_URL. Flags: --check-only (print and check, never write),
// --init (allow a fresh local database with no migration history).
// Never prints the URL, user or password. Run by plain `node` (type stripping).
import { describeTarget, MigrationError, migrationUrl, redact, runMigrations } from "../data/platform/migrations.ts";

const USAGE = "Usage: DATABASE_URL=<url> npm run db:migrate [-- --check-only] [-- --init]";

async function main(argv: string[]): Promise<number> {
  const known = new Set(["--check-only", "--init"]);
  const unknown = argv.filter((a) => !known.has(a));
  if (unknown.length > 0) {
    console.error(`Unknown option: ${unknown.join(" ")}\n${USAGE}`);
    return 1;
  }
  const checkOnly = argv.includes("--check-only");
  const init = argv.includes("--init");
  const raw = process.env.DATABASE_URL ?? "";

  try {
    const url = migrationUrl(raw);
    console.log(`Database: ${describeTarget(url)}`);
    console.log(checkOnly ? "Mode: check only" : "Mode: apply");
    const result = await runMigrations({
      url,
      folder: "db/migrations",
      apply: !checkOnly,
      init,
      log: (line) => console.log(redact(line, raw)),
    });
    console.log(result.appliedNow.length ? `Done: applied ${result.appliedNow.length} migration(s).` : "Done: nothing to do.");
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const prefix = error instanceof MigrationError ? "" : "Migration failed: ";
    console.error(redact(`${prefix}${message}`, raw));
    return 1;
  }
}

process.exitCode = await main(process.argv.slice(2));
