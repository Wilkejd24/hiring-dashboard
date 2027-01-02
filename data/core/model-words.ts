/**
 * What any text a model wrote is repaired and checked for before it is shown: job posts
 * (`data/hiring/role-posts-check.ts`) and the design brief's draft. Pure.
 */

/** Safe repairs: em dashes, exclamation points, emoji and bold marks. */
export function repairText(text: string): string {
  return text
    .replace(/\s*[—―]\s*/g, ", ")
    .replace(/([?.])!+|!+([?.])/g, "$1$2")
    .replace(/!+/g, ".")
    .replace(/[^\S\n]*[\p{Extended_Pictographic}\uFE0F\u200D]+/gu, "")
    .replace(/\*\*/g, "")
    .trim();
}

const NOT_PLAIN = /(https?:\/\/|www\.|\]\(|<[a-z!/]|[\p{Extended_Pictographic}]|(^|\s)#[\p{L}\p{N}_]+)/iu;
const ADDRESS = /[\w-]+\.(?:com|org|net|church|edu|gov|info|io|co|us)\b/i;

/** A link, an address, markup or a hashtag. */
export const hasLinkOrMarkup = (text: string) => NOT_PLAIN.test(text) || ADDRESS.test(text);

/** The numbers written in digits, without their thousands commas. */
export const digitsIn = (text: string) => (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,/g, ""));
export const wordCount = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
