import { splitAddresses } from "@/data/core/addresses";

/**
 * True when a state-changing request comes from a page of this app (CSRF).
 * The browser's `Origin` must match the request's own host, or the app's
 * configured URL (`BETTER_AUTH_URL`) when a proxy rewrites the host. A
 * cross-site `Sec-Fetch-Site` is refused even with a matching origin.
 * Once staff have their own address (story 19.13) the origin must be one of
 * the two addresses and the one the request came to; no forwarded host is read.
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
  const split = splitAddresses();
  if (split) {
    const own = request.headers.get("host") ?? new URL(request.url).host;
    return (originUrl.origin === split.jobs || originUrl.origin === split.staff) && originUrl.host === own;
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

/**
 * True for a GET the browser did not mark as coming from another site: a
 * link clicked on a page of this app (`same-origin`), an address typed or
 * bookmarked (`none`), or a client that sends no `Sec-Fetch-Site`. Used by
 * download routes (exports), which a link starts, so there is no `Origin`.
 */
export function isSameSiteNavigation(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return site === null || site === "same-origin" || site === "none";
}
