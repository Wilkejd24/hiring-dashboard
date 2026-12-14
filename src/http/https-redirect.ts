/**
 * INV-10: a plain-HTTP request gets a permanent redirect to the same URL over HTTPS.
 * workers.dev serves HTTP as well as HTTPS, so the Worker entry (worker.ts) calls this
 * before handing the request to the app. Local hosts are left alone for development.
 */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function httpsRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  if (url.protocol !== "http:" || LOCAL_HOSTS.has(url.hostname)) return null;
  const target = `https://${url.host}${url.pathname}${url.search}`;
  // 308 keeps the method and body, so a POST is not silently turned into a GET.
  return new Response(null, { status: 308, headers: { Location: target } });
}
