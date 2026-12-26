// The address a personal link opens and the cookie that keeps it on `/my`.

/** The cookie that carries the token on `/my` (AD-E4-2). */
export const APPLICANT_COOKIE = "hd_applicant";
/** 30 days, in seconds. */
export const APPLICANT_COOKIE_MAX_AGE = 2_592_000;

/** The app's public URL (`BETTER_AUTH_URL`, no trailing slash), or null when unset or not a URL. */
export function linkBaseUrl(): string | null {
  const base = process.env.BETTER_AUTH_URL?.trim().replace(/\/+$/, "");
  if (!base) return null;
  try {
    new URL(base);
    return base;
  } catch {
    return null;
  }
}

/** The address a personal link opens: `BETTER_AUTH_URL` + `/my/open/<token>`. Throws when BETTER_AUTH_URL is unset. */
export function applicantLinkUrl(token: string): string {
  const base = linkBaseUrl();
  if (!base) throw new Error("BETTER_AUTH_URL is not set.");
  return `${base}/my/open/${token}`;
}

/** `Secure` when the app's configured URL is https (decided from BETTER_AUTH_URL, not the request, which can be http behind a proxy). */
function cookieSecure(): boolean {
  const base = linkBaseUrl();
  return base !== null && new URL(base).protocol === "https:";
}

/** The `Set-Cookie` value that stores a working token on `/my` (AD-E4-2). */
export function applicantCookie(token: string): string {
  return [`${APPLICANT_COOKIE}=${token}`, "HttpOnly", ...(cookieSecure() ? ["Secure"] : []), "SameSite=Lax", "Path=/my", `Max-Age=${APPLICANT_COOKIE_MAX_AGE}`].join("; ");
}

/** The `Set-Cookie` value that removes the applicant cookie. */
export function clearedApplicantCookie(): string {
  return [`${APPLICANT_COOKIE}=`, "HttpOnly", ...(cookieSecure() ? ["Secure"] : []), "SameSite=Lax", "Path=/my", "Max-Age=0"].join("; ");
}
