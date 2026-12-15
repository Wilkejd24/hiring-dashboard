/**
 * The client's network address for the share link throttle (AD-28): only
 * `CF-Connecting-IP`, set by Cloudflare. IPv6 addresses are grouped by their
 * /64 (one home or phone network holds a whole /64). With no header (local
 * development, tests), null: nothing is throttled.
 */
export function clientAddress(headers: Headers): string | null {
  const raw = headers.get("cf-connecting-ip")?.trim();
  if (!raw) return null;
  return raw.includes(":") ? ipv6Prefix64(raw) ?? raw.toLowerCase() : raw;
}

/** The first four groups of an IPv6 address, expanded, as `a:b:c:d::/64`; null when it does not parse. */
export function ipv6Prefix64(address: string): string | null {
  const text = address.toLowerCase().replace(/%.*$/, "");
  // An embedded IPv4 tail (::ffff:1.2.3.4) sits in the low 64 bits; drop it.
  const withoutV4 = text.replace(/:(\d{1,3}\.){3}\d{1,3}$/, ":0:0");
  const halves = withoutV4.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}
