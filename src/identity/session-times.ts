/** How long a session lasts and how often it slides, with no library imports: the browser's keep-alive reads them too. */

/** Sessions end after 7 idle days (E01-REQ-06)... */
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
/** ...and slide forward at most once an hour while in use. */
export const SESSION_UPDATE_AGE_SECONDS = 60 * 60;

/**
 * How long until the auth route would next slide this session, in milliseconds: it does nothing before that. Zero
 * (ask again next time) when the answer can't be read. `serverDate` is the response's own `Date`, so the browser's
 * clock does not matter.
 */
export function msUntilSessionSlides(answer: unknown, serverDate: string | null): number {
  const expiresAt = Date.parse((answer as { session?: { expiresAt?: string } } | null)?.session?.expiresAt ?? "");
  const left = expiresAt - (SESSION_TTL_SECONDS - SESSION_UPDATE_AGE_SECONDS) * 1000 - Date.parse(serverDate ?? "");
  return left > 0 ? left : 0;
}
