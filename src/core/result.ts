/**
 * What every server action returns (spine: Errors). `fields` carries
 * per-field messages for forms when the input failed validation; `details`
 * carries ids a page needs to act on a refusal (for example, a link target).
 */
export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: { code: string; message: string; fields?: Record<string, string>; details?: Record<string, string> };
    };

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail<T = never>(
  code: string,
  message: string,
  fields?: Record<string, string>,
  details?: Record<string, string>,
): ActionResult<T> {
  return { ok: false, error: { code, message, ...(fields ? { fields } : {}), ...(details ? { details } : {}) } };
}
