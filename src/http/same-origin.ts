/**
 * True when a state-changing request comes from a page of this app (CSRF).
 * The browser's `Origin` must match the request's own host, or the app's
 * configured URL (`BETTER_AUTH_URL`) when a proxy rewrites the host. A
 * cross-site `Sec-Fetch-Site` is refused even with a matching origin.
 */
export function isSameOrigin(request: Request, appUrl: string | undefined = process.env.BETTER_AUTH_URL): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  if (originUrl.host === host) return true;
  if (!appUrl) return false;
  try {
    return new URL(appUrl).origin === originUrl.origin;
  } catch {
    return false;
  }
}
