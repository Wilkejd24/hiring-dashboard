import { splitAddresses, type Addresses } from "@/data/core/addresses";
import { APPEARANCE_COOKIE } from "@/data/core/appearance";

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

/** Marks a browser staff used on the jobs address, so a saved icon for `/` still opens the portal after that session ends. Says nothing about who. */
export const STAFF_BROWSER_COOKIE = "staff_browser";
const STAFF_COOKIES = new Set([STAFF_BROWSER_COOKIE, APPEARANCE_COOKIE, "better-auth.session_token", "__Secure-better-auth.session_token"]);

function isStaffBrowser(request: Request): boolean {
  return (request.headers.get("cookie") ?? "").split(";").some((part) => STAFF_COOKIES.has(part.split("=")[0].trim()));
}

function moved(origin: string, path: string, staffBrowser = false): Response {
  // Joined as text: a path starting with "//" must not be read as another host. 302, so the switch can be undone.
  const headers = new Headers({ Location: `${origin}${path}`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  if (staffBrowser) headers.append("Set-Cookie", `${STAFF_BROWSER_COOKIE}=1; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${origin.startsWith("https:") ? "; Secure" : ""}`);
  return new Response(null, { status: 302, headers });
}

/** The page asked for on the other address, as a redirect; null when this address answers it. */
function otherAddress(request: Request, url: URL, { jobs, staff }: Addresses): Response | null {
  const side = sideOf(url.pathname);
  const path = `${url.pathname}${url.search}`;
  if (url.origin === jobs) {
    const known = isStaffBrowser(request);
    // A visitor who types the bare address wants the jobs; staff's old bookmark or icon wants the portal.
    if (side === "home") return known ? moved(staff, path, true) : moved(jobs, "/jobs");
    return side === "staff" ? moved(staff, path, known) : null;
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
