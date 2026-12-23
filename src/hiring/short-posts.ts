import { applyLink } from "./board-links";

/**
 * Short posts for places that are not job boards, built from the role's public
 * fields by code. A missing field drops its sentence. Pure, so the boards page
 * can use it in the browser.
 */

/** Each `key` is a source key (./sources.ts), so applications from the post are counted. */
export const SHORT_POSTS = [
  { key: "facebook", name: "Facebook", hint: "For the church's Page or your own feed" },
  { key: "instagram", name: "Instagram", hint: "A caption. Links there can't be tapped, so it gives the short address" },
  { key: "linkedin", name: "LinkedIn", hint: "An update from you, not the job listing" },
  { key: "email", name: "Email", hint: "To someone you think should consider it" },
  { key: "bulletin", name: "Bulletin or newsletter", hint: "About 50 words" },
] as const;

export type ShortPostKey = (typeof SHORT_POSTS)[number]["key"];

export type ShortPostFields = {
  title: string;
  church: string;
  /** The church's town. */
  town: string;
  /** The role's location as "Lemont, IL"; left out when it only repeats the town. */
  location: string;
  employmentType: string | null;
  pay: string | null;
  applyBy: string | null;
  hook: string | null;
};

const sentence = (t: string) => (/[.!?…]["'”’)]?$/.test(t) ? t : `${t}.`);
const lines = (...parts: (string | null)[]) => parts.filter(Boolean).join("\n");
const paragraphs = (...parts: (string | null)[]) => parts.filter(Boolean).join("\n\n");

/**
 * The bulletin is printed and typed by hand, so it gives the list of openings,
 * always with `/jobs`: the bare address opens staff sign-in.
 */
/** The openings as someone types them: no scheme, no tag. */
export const listingsAddress = (origin: string) => `${origin.replace(/^https?:\/\//, "").replace(/\/+$/, "")}/jobs`;

const listingsLink = (origin: string, key: string) => `${origin.replace(/\/+$/, "")}/jobs?source=${key}`;

export function shortPost(key: ShortPostKey, f: ShortPostFields, origin: string, roleId: string): string {
  const link = applyLink(origin, roleId, key);
  const hook = f.hook?.trim() ? sentence(f.hook.trim()) : null;
  // "Lemont" and "Lemont, IL" are already said; anywhere else is worth a line.
  const where = f.location === f.town || f.location.startsWith(`${f.town},`) ? null : f.location;
  const facts = [f.employmentType, where].filter(Boolean).join(", ");
  const opening = `${f.church} in ${f.town} is hiring: ${f.title}${facts ? ` (${facts})` : ""}.`;
  const pay = f.pay ? `Pay: ${f.pay}.` : null;
  const applyBy = f.applyBy ? `Apply by ${f.applyBy}.` : null;
  if (key === "instagram") {
    return paragraphs(opening, hook, lines(pay, applyBy), `Apply at ${listingsAddress(origin)}`, "If someone comes to mind, please pass this on.");
  }
  if (key === "facebook" || key === "linkedin") {
    return paragraphs(opening, hook, lines(pay, applyBy), `Read more and apply: ${link}`, "If someone comes to mind, please pass this on.");
  }
  if (key === "email") {
    return paragraphs(
      "Hello,",
      `I wanted you to know that ${opening.replace(/\.$/, "")}.`,
      hook,
      lines(pay, applyBy),
      "Would you, or someone you know, be a good fit? Please feel free to forward this.",
      `The full description and application are here:\n${link}`,
      "Thank you, and blessings,",
    );
  }
  return lines([opening, hook, pay, applyBy, "Know someone who would serve well here? Please pass this on."].filter(Boolean).join(" "), `Apply: ${listingsLink(origin, key)}`);
}
