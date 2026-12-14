/**
 * What every server action returns (spine: Errors). `fields` carries
 * per-field messages for forms when the input failed validation.
 */
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail<T = never>(code: string, message: string, fields?: Record<string, string>): ActionResult<T> {
  return { ok: false, error: fields ? { code, message, fields } : { code, message } };
}
