/**
 * The app's move from its workers.dev address to its own domain (README, "Changing the public address").
 * Once `BETTER_AUTH_URL` names another host, a page asked for on a `.workers.dev` host is redirected to the
 * same path and query there. Until then nothing changes. 302, not permanent, so the switch can be rolled back.
 * POSTs and `/internal/*` (webhooks, jobs) are still answered on the old address.
 * Nothing is logged: paths can carry personal link tokens.
 */
export function oldAddressRedirect(request: Request, appUrl: string | undefined): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  if (!url.hostname.endsWith(".workers.dev") || url.pathname.startsWith("/internal/")) return null;
  let target: URL;
  try {
    target = new URL(appUrl?.trim() ?? "");
  } catch {
    return null;
  }
  if (target.protocol !== "https:" || target.host === url.host) return null;
  return new Response(null, {
    status: 302,
    headers: {
      // Joined as text: a path starting with "//" must not be read as another host.
      Location: `${target.origin}${url.pathname}${url.search}`,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
