/**
 * Browsers ask for `/favicon.ico` and `/apple-touch-icon*.png` on their own. `favicon.ico` and `apple-touch-icon.png`
 * are static files (public/), served before the Worker runs; the other sizes have no file, and each used to run the
 * whole Next server to render its not-found page. The Worker entry (worker.ts) answers those here instead: a 404 with
 * no app code loaded, kept a day in the browser's cache.
 */
const ICON_PATHS = /^\/(favicon\.ico|apple-touch-icon(-\d+x\d+)?(-precomposed)?\.png)$/;

export function missingIcon(request: Request): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (!ICON_PATHS.test(new URL(request.url).pathname)) return null;
  return new Response(null, {
    status: 404,
    headers: {
      "Cache-Control": "public, max-age=86400",
      "X-Robots-Tag": "noindex, nofollow",
      "Strict-Transport-Security": "max-age=31536000",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
