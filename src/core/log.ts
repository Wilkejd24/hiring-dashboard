import { DrizzleQueryError } from "drizzle-orm/errors";

/**
 * AD-15, INV-10: what a log line may say about an error. Only its kind (the
 * class name) and, for a database or system error, its code (a Postgres
 * SQLSTATE such as `23505`, or a Node code such as `ECONNREFUSED`). Never the
 * message, the stack or the error itself: a failed query's message carries its
 * parameters (names, emails, file names), and Cloudflare keeps the logs.
 *
 * Use it as `console.error("event.name", { ...ids, ...errorFields(error) })`.
 * A source scan (tests/integration/log-fields.test.ts) refuses any other way
 * of logging an error.
 */
export type ErrorFields = { error: string; code?: string };

const SAFE_CODE = /^[A-Z0-9_]{1,40}$/;

function codeOf(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const code = (value as { code?: unknown }).code;
  return typeof code === "string" && SAFE_CODE.test(code) ? code : undefined;
}

/**
 * The error's kind: its name, or "DrizzleQueryError" for Drizzle's query error,
 * which leaves its name at "Error". Checked with `instanceof`, not the class
 * name, because the production build's minifier renames classes (story 6.3
 * review), or by its `query` and `params` fields when another bundled copy of
 * drizzle-orm made the error. Other unnamed errors stay "Error"; their `code` tells more.
 */
function kindOf(error: Error): string {
  if (error instanceof DrizzleQueryError) return "DrizzleQueryError";
  // Next.js bundles its own copy of drizzle-orm for instrumentation, where
  // `instanceof` misses: recognise the class by its own fields too.
  if (error.name === "Error" && "query" in error && "params" in error) return "DrizzleQueryError";
  return error.name;
}

export function errorFields(error: unknown): ErrorFields {
  if (!(error instanceof Error)) return { error: error === null ? "null" : typeof error };
  // Drizzle wraps the driver's error (DrizzleQueryError, with the pg error as `cause`).
  const code = codeOf(error) ?? codeOf(error.cause);
  const kind = kindOf(error);
  return code ? { error: kind, code } : { error: kind };
}

/**
 * Launch-check item 9, the last gap: errors the app does not log itself.
 * Next.js logs an error a page re-throws by passing the error object to the console, message
 * and stack included, and for a failed query that message lists its values
 * (ids, the words searched, an address in a bad link). The guard wraps the
 * console's methods once per process, so every argument that is an error, or a
 * plain object holding one, becomes `errorFields` (plus Next's `digest`, a hash
 * that matches the error to its page), and query text left in a string is cut.
 * Installed by `worker.ts` on Cloudflare and by `instrumentation.ts` under
 * `next start`; not in `next dev`, where full errors help and the data is local.
 */
const GUARDED = Symbol.for("hiring-dashboard.log-guard");
const METHODS = ["error", "warn", "log", "info", "debug"] as const;
type Guardable = Partial<Record<(typeof METHODS)[number], (...args: unknown[]) => void>> & { [GUARDED]?: true };

const SAFE_DIGEST = /^[A-Za-z0-9_-]{1,64}$/;
const QUERY_TEXT = /(Failed query:|params:)[\s\S]*/;

function isErrorLike(value: unknown): value is Error {
  return value instanceof Error || (typeof value === "object" && value !== null && "stack" in value && "message" in value);
}

function guardedError(error: Error): ErrorFields & { digest?: string } {
  const fields: ErrorFields & { digest?: string } = error instanceof Error ? errorFields(error) : { error: "Error" };
  const digest = (error as { digest?: unknown }).digest;
  if (typeof digest === "string" && SAFE_DIGEST.test(digest)) fields.digest = digest;
  return fields;
}

/** One log argument, as the guard passes it on. */
export function guardLogArg(value: unknown): unknown {
  if (isErrorLike(value)) return guardedError(value);
  if (typeof value === "string") return value.replace(QUERY_TEXT, "$1 [removed]");
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const entries = Object.entries(value as Record<string, unknown>);
    if (!entries.some(([, v]) => isErrorLike(v) || (typeof v === "string" && QUERY_TEXT.test(v)))) return value;
    return Object.fromEntries(entries.map(([k, v]) => [k, isErrorLike(v) ? guardedError(v) : typeof v === "string" ? guardLogArg(v) : v]));
  }
  return value;
}

/** Wraps the target's log methods (default: the global console) once. */
export function installLogGuard(target: Guardable = console as unknown as Guardable): void {
  if (target[GUARDED]) return;
  for (const method of METHODS) {
    const original = target[method];
    if (typeof original !== "function") continue;
    target[method] = (...args: unknown[]) => original.apply(target, args.map(guardLogArg));
  }
  target[GUARDED] = true;
}

export function isLogGuarded(target: object = console): boolean {
  return (target as Guardable)[GUARDED] === true;
}
