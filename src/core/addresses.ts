/**
 * Story 19.13: one app, two addresses. `BETTER_AUTH_URL` is the jobs address (listings, applying, applicants, committees,
 * new hires) and `STAFF_URL` the staff one. While `STAFF_URL` is unset, or is not a usable address of its own, there is
 * one address and everything uses `BETTER_AUTH_URL`. These two are the whole list of hosts the app trusts once split:
 * never a host a request names.
 */
export type Addresses = { jobs: string; staff: string };
type Env = { BETTER_AUTH_URL?: string; STAFF_URL?: string };

/** The origin of an https address (http only on this computer), or null. */
function originOf(raw: string | undefined): string | null {
  try {
    const url = new URL(raw?.trim() ?? "");
    const local = /^(.+\.)?localhost$/.test(url.hostname) || url.hostname === "127.0.0.1";
    return url.protocol === "https:" || (url.protocol === "http:" && local) ? url.origin : null;
  } catch {
    return null;
  }
}

/** The two origins, or null while there is one address. */
export function splitAddresses(env: Env = process.env as Env): Addresses | null {
  const staff = originOf(env.STAFF_URL);
  const jobs = staff && originOf(env.BETTER_AUTH_URL);
  return staff && jobs && staff !== jobs ? { jobs, staff } : null;
}

/** The address staff use, for sign-in, the Google return address and links meant for staff: `BETTER_AUTH_URL` as it is set, until split. */
export function staffUrl(env: Env = process.env as Env): string | undefined {
  return splitAddresses(env)?.staff ?? env.BETTER_AUTH_URL;
}

/** `staffUrl` for joining a path onto: no trailing slash, or null when it is not set. */
export function staffBaseUrl(env: Env = process.env as Env): string | null {
  return staffUrl(env)?.trim().replace(/\/+$/, "") || null;
}

/** A link from a staff page to a public one: the path alone until split, then on the jobs address. */
export function publicHref(path: string, env: Env = process.env as Env): string {
  return `${splitAddresses(env)?.jobs ?? ""}${path}`;
}
