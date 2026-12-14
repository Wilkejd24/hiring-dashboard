import type * as z from "zod";

/** Per-field messages from a Zod error, for forms. Keyed by the first path segment. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    fields[key] ??= issue.message;
  }
  return fields;
}

/** True when Postgres refused a write as a duplicate (unique violation). */
export function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: unknown }).code === "23505") return true;
  }
  return false;
}

/**
 * AD-20: a domain operation refuses the actor for a record-level rule (for
 * example, editing another user's note). Domain modules throw it; the data
 * access layer records a `refused` event with `rule` and returns `forbidden`
 * with `message`. `rule` is an enum-like value safe for audit details.
 */
export class NotPermittedError extends Error {
  constructor(
    readonly rule: string,
    message: string,
  ) {
    super(message);
    this.name = "NotPermittedError";
  }
}
