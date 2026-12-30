import { splitAddresses, type Addresses } from "@/data/core/addresses";

/**
 * Story 19.13: which address answers which page, once `STAFF_URL` is set (data/core/addresses.ts). The Worker entry
 * (worker.ts) asks here before the app loads. The visitor's host is the request URL's: the Pages project passes the
 * request on unchanged, and Cloudflare, not the visitor, decides which host reaches it. `X-Forwarded-Host` is never read.
 * With `STAFF_URL` unset nothing here does anything. Nothing is logged: paths can carry personal link tokens.
 */

/** First path segments that belong to the jobs address: the pages under (apply), (embed), (review) and /r. */
const PUBLIC = new Set(["jobs", "embed", "my", "r", "review", "sitemap.xml"]);
/** Answered on both: document links, webhooks and jobs, and static files. */
const EITHER = new Set(["files", "internal", "_next", ".well-known", "careers", "staff-app", "pdfjs", "sqljs", "robots.txt", "favicon.ico", "icon.svg", "church-logo.png", "apple-touch-icon.png"]);

/** Whose page a path is. Anything not listed is staff's, so a new staff page needs nothing here. */
export function sideOf(pathname: string): "home" | "public" | "either" | "staff" {
  if (pathname === "/") return "home";
  const first = pathname.split("/")[1];
  if (PUBLIC.has(first)) return "public";
  return first === "" || EITHER.has(first) ? "either" : "staff";
}

function moved(origin: string, path: string): Response {
  // Joined as text: a path starting with "//" must not be read as another host. 302, so the switch can be undone.
  const headers = { Location: `${origin}${path}`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  return new Response(null, { status: 302, headers });
}

/** The page asked for on the other address, as a redirect; null when this address answers it. */
function otherAddress(request: Request, url: URL, { jobs, staff }: Addresses): Response | null {
  const side = sideOf(url.pathname);
  const path = `${url.pathname}${url.search}`;
  if (url.origin === jobs) {
    // The bare address is the jobs page for everyone, staff included (hiring manager, 2026-12-29).
    if (side === "home") return moved(jobs, "/jobs");
    return side === "staff" ? moved(staff, path) : null;
  }
  if (url.origin === staff && side === "public") {
    // Settings > Website previews the embedded list in a frame, which only its own address may show.
    const ownFrame = url.pathname === "/embed/jobs" && request.headers.get("sec-fetch-dest") === "iframe" && request.headers.get("sec-fetch-site") === "same-origin";
    return ownFrame ? null : moved(jobs, path);
  }
  return null;
}

/**
 * The answer that needs no app, or null. A page is redirected to its own address. Anything that changes something is
 * refused unless it was sent to one of the two addresses, and by a page of that same address when the browser says
 * (`Origin: null`, a form's under no-referrer, is left to the route). Webhooks (`/internal/*`) check their own signature.
 */
export function staffHostAnswer(request: Request, env: { BETTER_AUTH_URL?: string; STAFF_URL?: string }): Response | null {
  const split = splitAddresses(env);
  if (!split) return null;
  const url = new URL(request.url);
  if (request.method === "GET" || request.method === "HEAD") return otherAddress(request, url, split);
  if (request.method === "OPTIONS" || url.pathname.startsWith("/internal/")) return null;
  const origin = request.headers.get("origin");
  const listed = url.origin === split.jobs || url.origin === split.staff;
  if (listed && (!origin || origin === "null" || origin === url.origin)) return null;
  return new Response("This was sent from another address. Reload the page and try again.", { status: 403, headers: { "Cache-Control": "no-store" } });
}

/** The request with the host it really came to, once split: Next.js believes `X-Forwarded-Host` over `Host`, and a visitor can send any. */
export function withOwnHost(request: Request, env: { BETTER_AUTH_URL?: string; STAFF_URL?: string }): Request {
  if (!splitAddresses(env)) return request;
  const { host } = new URL(request.url);
  if (!request.headers.has("x-forwarded-host") && request.headers.get("host") === host) return request;
  const headers = new Headers(request.headers);
  headers.delete("x-forwarded-host");
  headers.set("host", host);
  return new Request(request, { headers });
}
