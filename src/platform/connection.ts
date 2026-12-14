const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const WEAK_SSL_MODES = new Set(["disable", "allow", "prefer"]);

/**
 * Returns the connection string to use for a direct (non-Hyperdrive) database
 * connection. Anything off this machine must be encrypted (INV-10): a missing
 * or weak `sslmode` becomes `verify-full`. Local connections are left alone.
 */
export function connectionStringFor(url: string): string {
  if (!url) throw new Error("DATABASE_URL is not set");
  const parsed = new URL(url);
  if (LOCAL_HOSTS.has(parsed.hostname)) return url;
  const mode = parsed.searchParams.get("sslmode");
  if (!mode || WEAK_SSL_MODES.has(mode)) parsed.searchParams.set("sslmode", "verify-full");
  return parsed.toString();
}
