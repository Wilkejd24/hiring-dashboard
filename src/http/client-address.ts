/**
 * The client's network address for the share link throttle (AD-28): only
 * `CF-Connecting-IP`, set by Cloudflare. IPv6 addresses are grouped by their
 * /64 (one home or phone network holds a whole /64); an IPv4-mapped IPv6
 * address (`::ffff:a.b.c.d`) is its IPv4 address. With no header (local
 * development, tests), null: nothing is throttled.
 */
export function clientAddress(headers: Headers): string | null {
  const raw = headers.get("cf-connecting-ip")?.trim();
  if (!raw) return null;
  if (!raw.includes(":")) return raw;
  const groups = expandIpv6(raw);
  if (!groups) return raw.toLowerCase();
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return [groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff].join(".");
  }
  return prefix64(groups);
}

/** The eight 16-bit groups of an IPv6 address (an IPv4 tail becomes two groups); null when it does not parse. */
function expandIpv6(address: string): number[] | null {
  let text = address.toLowerCase().replace(/%.*$/, "");
  const v4 = text.match(/:((?:\d{1,3}\.){3}\d{1,3})$/);
  if (v4) {
    const octets = v4[1].split(".").map(Number);
    if (octets.some((o) => o > 255)) return null;
    text = `${text.slice(0, -v4[1].length)}${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const parts = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (parts.length !== 8 || parts.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return parts.map((g) => parseInt(g, 16));
}

const prefix64 = (groups: number[]) => `${groups.slice(0, 4).map((g) => g.toString(16)).join(":")}::/64`;

/** The first four groups of an IPv6 address as `a:b:c:d::/64`; null when it does not parse. */
export function ipv6Prefix64(address: string): string | null {
  const groups = expandIpv6(address);
  return groups ? prefix64(groups) : null;
}
