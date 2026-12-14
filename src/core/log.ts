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
 * review). Other unnamed errors stay "Error"; their `code` tells more.
 */
function kindOf(error: Error): string {
  if (error instanceof DrizzleQueryError) return "DrizzleQueryError";
  return error.name;
}

export function errorFields(error: unknown): ErrorFields {
  if (!(error instanceof Error)) return { error: error === null ? "null" : typeof error };
  // Drizzle wraps the driver's error (DrizzleQueryError, with the pg error as `cause`).
  const code = codeOf(error) ?? codeOf(error.cause);
  const kind = kindOf(error);
  return code ? { error: kind, code } : { error: kind };
}
