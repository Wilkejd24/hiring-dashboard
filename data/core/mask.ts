/**
 * Masks an address typed at sign-in for the permanent audit log (retro A11,
 * hiring manager 2026-12-14): the local part's first character, `***`, then
 * `@` and the full domain, e.g. `j***@example.org`. Trimmed and lowercased
 * first. Text with no `@` becomes `***`. Older rows were masked once, the same
 * way, by migration 0010 (story 6.3, hiring manager 2026-12-14); keep the two in step.
 */
export function maskEmail(typed: string): string {
  const email = typed.trim().toLowerCase();
  const at = email.lastIndexOf("@");
  if (at < 0) return "***";
  return `${email.slice(0, Math.min(at, 1))}***@${email.slice(at + 1)}`;
}
