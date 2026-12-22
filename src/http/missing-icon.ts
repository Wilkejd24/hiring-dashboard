/**
 * Browsers ask for `/favicon.ico` and `/apple-touch-icon*.png` on their own. The app has neither file, and no static
 * asset matches, so each of those used to run the whole Next server to render its not-found page. The Worker entry
 * (worker.ts) answers them here instead: the same 404, so tabs and bookmarks look as before, with no app code loaded.
 * A day in the browser's cache: nothing personal, and an icon added later shows by the next day.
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
