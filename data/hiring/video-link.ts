/**
 * The rules for a video link typed by a stranger (D10). Pure: no database,
 * safe in client components. Nothing is fetched.
 */

export const VIDEO_URL_MAX = 2000;
export const VIDEO_URL_REQUIRED = "Paste the link to your video.";
export const VIDEO_URL_HTTPS = "Use a link that starts with https://.";
const LINK_TOO_LONG = `Keep the link under ${(VIDEO_URL_MAX + 1).toLocaleString("en-US")} characters.`;

/** One `https` link, at most 2,000 characters, with no spaces and no user name or password in it. */
export function checkVideoLink(link: string): { ok: true; href: string } | { ok: false; message: string } {
  const refused = (message: string) => ({ ok: false as const, message });
  if (link === "") return refused(VIDEO_URL_REQUIRED);
  if (link.length > VIDEO_URL_MAX) return refused(LINK_TOO_LONG);
  if (/\s/.test(link)) return refused("A link has no spaces in it.");
  let parsed: URL;
  try {
    parsed = new URL(link);
  } catch {
    return refused(VIDEO_URL_HTTPS);
  }
  if (parsed.protocol !== "https:" || !parsed.hostname) return refused(VIDEO_URL_HTTPS);
  if (parsed.username || parsed.password) return refused("Use the video's share link, without a user name or password in it.");
  if (parsed.href.length > VIDEO_URL_MAX) return refused(LINK_TOO_LONG);
  return { ok: true, href: parsed.href };
}

const SITES: [host: string, name: string][] = [
  ["youtube.com", "YouTube"],
  ["youtu.be", "YouTube"],
  ["vimeo.com", "Vimeo"],
  ["drive.google.com", "Google Drive"],
  ["loom.com", "Loom"],
];

/** The site a stored link goes to, by its own address only: a known name, or the host as it is written. */
export function videoSite(url: string): string {
  const host = new URL(url).hostname.replace(/^www\./, "");
  return SITES.find(([site]) => host === site || host.endsWith(`.${site}`))?.[1] ?? host;
}
