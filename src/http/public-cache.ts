import { churchDate } from "@/src/core/church-date";
import { errorFields } from "@/src/core/log";
import { KNOWN_SOURCES, normalizeSource } from "@/src/hiring/sources";
import type { R2BucketLike } from "@/src/platform/files";
import { markPublicPagesChanged, PUBLIC_VERSION_KEY } from "@/src/platform/public-version";

/**
 * Perf: the public pages are answered from a stored copy, before the app (Next.js) loads, so a visitor to a fresh
 * isolate does not wait for it to start. Only `/jobs`, a job page, the two share images, `/embed/jobs` and `/sign-in`,
 * and only for a GET with no cookie and no authorization. The app is asked for a copy with none of the visitor's headers, so a
 * stored page cannot hold anything about anyone.
 *
 * A stored copy is used only while all of these are unchanged: the deployed version, the data version
 * (public-version.ts, renewed by every save) and the church's date (a role stops showing after its apply-by date);
 * and never for longer than MAX_AGE_MS. Any failure here falls through to the app.
 */
export const MAX_AGE_MS = 60 * 60 * 1000;

const PAGE_PREFIX = "internal/public-pages/";
/** The render request's user agent. Next.js puts metadata in <head> for it, which suits every reader of the copy. */
const RENDER_AGENT = "facebookexternalhit/1.1 (public-pages)";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PATHS = new RegExp(`^/(jobs|jobs/opengraph-image|jobs/${UUID}|jobs/${UUID}/opengraph-image|embed/jobs|sign-in)$`);

type Env = { DOCUMENTS?: R2BucketLike; CF_VERSION_METADATA?: { id?: string } };
type Ctx = { waitUntil(promise: Promise<unknown>): void };
type App = (request: Request) => Promise<Response>;

/**
 * The path (and query) a stored copy is rendered from, or null when this request must reach the app.
 * The job pages' server render does not read the query (`?source=` is read in the browser, which keeps its own
 * address), so it is dropped. The embed list puts the source into its links: only known sources are stored, and a
 * department filter is not. `/sign-in` is stored only with no query at all: its refused-link message and `next` come
 * from the query (and its redirect for someone signed in needs a cookie, so it never applies here).
 */
export function storedPath(request: Request): string | null {
  if (request.method !== "GET") return null;
  const headers = request.headers;
  for (const name of ["cookie", "authorization", "rsc", "next-action", "next-router-prefetch", "next-router-state-tree"]) {
    if (headers.has(name)) return null;
  }
  const url = new URL(request.url);
  if (!PATHS.test(url.pathname) || url.searchParams.has("_rsc")) return null;
  if (url.pathname === "/sign-in") return url.search ? null : url.pathname;
  if (url.pathname !== "/embed/jobs") return url.pathname;
  if (url.searchParams.has("department")) return null;
  const source = normalizeSource(url.searchParams.getAll("source")) || normalizeSource(url.searchParams.getAll("utm_source"));
  if (!source) return url.pathname;
  return KNOWN_SOURCES.some((s) => s.key === source) ? `${url.pathname}?source=${source}` : null;
}

type Stored = { stamp: string; at: number; headers: [string, string][] };

/** A stored copy: one line of JSON, then the body. */
function pack(meta: Stored, body: Uint8Array): Uint8Array {
  const head = new TextEncoder().encode(`${JSON.stringify(meta)}\n`);
  const out = new Uint8Array(head.length + body.length);
  out.set(head);
  out.set(body, head.length);
  return out;
}

async function bytesAt(bucket: R2BucketLike, key: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const object = await bucket.get(key);
  return object ? new Uint8Array(await new Response(object.body).arrayBuffer()) : null;
}

function unpack(bytes: Uint8Array<ArrayBuffer>): { meta: Stored; body: Uint8Array<ArrayBuffer> } {
  const end = bytes.indexOf(10);
  return { meta: JSON.parse(new TextDecoder().decode(bytes.subarray(0, end))) as Stored, body: bytes.subarray(end + 1) };
}

/** A whole, successful page or image with nothing personal about it. `data-dgst` marks an error React streamed. */
function storable(response: Response, body: Uint8Array): boolean {
  if (response.status !== 200 || response.headers.has("set-cookie")) return false;
  const type = response.headers.get("content-type") ?? "";
  if (type.startsWith("image/png")) return true;
  return type.startsWith("text/html") && !new TextDecoder().decode(body).includes("data-dgst=");
}

async function publicPage(request: Request, path: string, bucket: R2BucketLike, deploy: string, ctx: Ctx, app: App, now: Date): Promise<Response> {
  const key = `${PAGE_PREFIX}${path}`;
  let stamp: string;
  try {
    const [version, stored] = await Promise.all([bytesAt(bucket, PUBLIC_VERSION_KEY), bytesAt(bucket, key)]);
    // Read before the render: a save that lands during it makes the copy stale, never current.
    stamp = `${deploy} ${version ? new TextDecoder().decode(version) : ""} ${churchDate(now)}`;
    if (stored) {
      const { meta, body } = unpack(stored);
      if (meta.stamp === stamp && now.getTime() - meta.at < MAX_AGE_MS) {
        return new Response(body, { headers: [...meta.headers, ["x-public-page", "stored"]] });
      }
    }
  } catch (error) {
    console.error("public_pages.read_failed", errorFields(error));
    return app(request);
  }

  const origin = new URL(request.url).origin;
  const response = await app(new Request(`${origin}${path}`, { headers: { accept: request.headers.get("accept") ?? "*/*", "user-agent": RENDER_AGENT } }));
  const body = new Uint8Array(await response.arrayBuffer());
  if (storable(response, body)) {
    const meta: Stored = { stamp, at: now.getTime(), headers: [...response.headers] };
    ctx.waitUntil(
      bucket.put(key, pack(meta, body)).catch((error: unknown) => console.error("public_pages.write_failed", errorFields(error))),
    );
  }
  return new Response(response.status === 204 || response.status === 304 ? null : body, response);
}

/** The Worker entry's way into the app: a stored public page when there is one, and a renewed data version after a save. */
export async function withPublicPages(request: Request, env: Env, ctx: Ctx, app: App, now: Date = new Date()): Promise<Response> {
  const bucket = env?.DOCUMENTS;
  if (!bucket) return app(request);
  if (request.method !== "GET" && request.method !== "HEAD" && request.method !== "OPTIONS") {
    // The session keep-alive and sign-in change nothing the public pages show.
    if (new URL(request.url).pathname.startsWith("/api/auth/")) return app(request);
    const response = app(request);
    // Registered before the app answers, so a visitor who disconnects mid-save can't stop it; also after a throw, since
    // the transaction may have committed first.
    const mark = () => markPublicPagesChanged(bucket);
    ctx.waitUntil(response.then(mark, mark));
    return response;
  }
  const deploy = env.CF_VERSION_METADATA?.id;
  const path = deploy ? storedPath(request) : null;
  return path && deploy ? publicPage(request, path, bucket, deploy, ctx, app, now) : app(request);
}
