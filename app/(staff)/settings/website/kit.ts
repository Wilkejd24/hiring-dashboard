/**
 * Pure helpers for the website kit (E13-REQ-12): the three snippets and the
 * app's public origin. Kept apart from the page so tests can reach them.
 */

/** The app's public origin (`BETTER_AUTH_URL`), never the request host. Null when unset or not a URL. */
export function publicOrigin(raw: string | undefined = process.env.BETTER_AUTH_URL): string | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export const IFRAME_TITLE = "Open positions at Christ Community Church";

export const careersLink = (origin: string) => `${origin}/jobs?source=website`;

/** One plain link with inline styles only: `#A65A31` is the app's `--accent`, which passes AA with white text. */
export function buttonSnippet(origin: string): string {
  return `<a href="${careersLink(origin)}" target="_blank" rel="noopener" style="display:inline-block;background:#A65A31;color:#ffffff;border-radius:8px;padding:12px 20px;font-size:16px;font-weight:600;text-decoration:none;font-family:Arial,Helvetica,sans-serif;">See open positions</a>`;
}

export function embedUrl(origin: string, department: string): string {
  return `${origin}/embed/jobs${department ? `?department=${encodeURIComponent(department)}` : ""}`;
}

export function iframeSnippet(origin: string, department: string): string {
  return `<iframe src="${embedUrl(origin, department)}" title="${IFRAME_TITLE}" width="100%" height="520" loading="lazy" style="border:0;"></iframe>`;
}
