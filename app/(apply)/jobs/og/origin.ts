import { headers } from "next/headers";

/** The site's address for absolute links in metadata: the configured URL, else this request's host. */
export async function appOrigin(): Promise<string> {
  const configured = process.env.BETTER_AUTH_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through to the request
    }
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (/^localhost(:\d+)?$/.test(host) ? "http" : "https");
  // Only a plain host and http(s): a forged header must not poison the links or throw.
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host) || !/^https?$/.test(proto)) return "http://localhost";
  return `${proto}://${host}`;
}
