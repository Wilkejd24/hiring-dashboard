import { cookieSecure } from "@/data/core/review-session";

/** `Secure` for cookies set from a server action: off only for plain http on localhost (design note). */
export function secureFromHeaders(h: Headers): boolean {
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const proto = h.get("x-forwarded-proto") ?? (local ? "http" : "https");
  return cookieSecure(`${proto}://${host || "invalid"}`);
}
