import * as z from "zod";
import type { WrittenText } from "./role-posts-model";

/**
 * The strict check of the model's answer: the shape, then the house rules. A
 * miss names the reason, which is sent back to the model once; a second miss
 * keeps the text built by code. Links and addresses are never accepted (code
 * adds them).
 */

const field = (max: number) => z.string().trim().min(1).max(max);
const bullet = field(400).transform((t) => t.replace(/^[-*•]\s+/, "").replace(/\s*\n\s*/g, " "));

export const writtenSchema = z.object({
  opening: field(600),
  church: field(800),
  duties: z.array(bullet).min(1).max(25),
  lookingFor: z.array(bullet).min(1).max(25),
  summary: field(400),
  titleSuggestion: z.union([field(80), z.literal("").transform(() => null), z.null()]),
  facebook: field(1500),
  facebookAsk: field(300),
  instagram: field(800),
  instagramAsk: field(200),
  linkedin: field(2000),
  linkedinAsk: field(300),
  emailSubject: field(150),
  email: field(2000),
  emailAsk: field(300),
  bulletin: field(600),
});

export const otherSchema = z.object({ text: field(3000) });

const NOT_PLAIN = /(https?:\/\/|www\.|\]\(|<[a-z!/]|[\p{Extended_Pictographic}]|(^|\s)#[\p{L}\p{N}_]+)/iu;
const ADDRESS = /[\w-]+\.(?:com|org|net|church|edu|gov|info|io|co|us)\b/i;
const STOCK = /\b(passionate|dynamic|exciting opportunity|rockstar|thriving|leverag(?:e|es|ed|ing)|foster(?:s|ed|ing)?|robust|vital|crucial|join our team)\b/gi;

/** Every money amount in the text, in dollars: "$52,000", "$52k", "52,000 dollars", "$18.50". */
const MONEY = /\$\s?(\d[\d,]*(?:\.\d+)?)(\s?(?:k\b|thousand\b))?|\b(\d[\d,]*(?:\.\d+)?)(\s?k)?\s+dollars\b/gi;

export function moneyAmounts(text: string): number[] {
  return [...text.matchAll(MONEY)].map((m) => {
    const n = Number((m[1] ?? m[3]).replace(/,/g, ""));
    return m[2] || m[4] ? n * 1000 : n;
  });
}

const numbers = (text: string) => (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,/g, ""));
const words = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

export type Source = {
  /** Everything public the model was given, as one text. */
  page: string;
  /** The role's pay, in dollars. */
  payAmounts: number[];
  church: string[];
};

export type Miss = { code: "bad_draft" | "wrong_pay"; reason: string };

type Piece = { name: string; text: string; max: number; /** Its first line must not be a stock opener. */ opens?: boolean };

function missIn(pieces: Piece[], source: Source, request = ""): Miss | null {
  const page = source.page.toLowerCase();
  const pay = [...source.payAmounts, ...moneyAmounts(source.page)];
  const known = new Set([...numbers(source.page), ...numbers(request), ...source.payAmounts.map(String)]);
  const bad = (reason: string): Miss => ({ code: "bad_draft", reason });
  for (const { name, text, max, opens } of pieces) {
    if (NOT_PLAIN.test(text) || ADDRESS.test(text)) return bad(`${name} has a link, address, markup, emoji or hashtag. Write plain words only.`);
    if (/[—―!]/.test(text)) return bad(`${name} has an em dash or an exclamation point. Use neither.`);
    const stock = [...text.matchAll(STOCK)].find((m) => !page.includes(m[0].toLowerCase()));
    if (stock) return bad(`${name} uses the stock phrase "${stock[0]}". Say it plainly.`);
    if (moneyAmounts(text).some((n) => !pay.includes(n))) return { code: "wrong_pay", reason: `${name} states a pay figure that isn't the job's. Leave pay out.` };
    const unknown = numbers(text.replace(MONEY, " ")).find((n) => !known.has(n));
    if (unknown) return bad(`${name} has the number ${unknown}, which isn't on the job page.`);
    if (words(text) > max) return bad(`${name} is too long: keep it under ${max} words.`);
    if (opens) {
      const first = text.trim().toLowerCase().replace(/\u2019/g, "'");
      if (/^["“]?(we're|we are) (now )?(hiring|looking for)\b/.test(first) || source.church.some((c) => first.startsWith(c.toLowerCase()))) {
        return bad(`${name} opens with "we're hiring", "we are looking for" or the church's name. Open with the person, a question, or the job page's own best line.`);
      }
    }
  }
  return null;
}

export function missInDraft(w: WrittenText, source: Source): Miss | null {
  return missIn(
    [
      { name: "The description", text: [w.opening, w.church, ...w.duties, ...w.lookingFor].join("\n"), max: 600, opens: true },
      { name: "summary", text: w.summary, max: 70 },
      { name: "titleSuggestion", text: w.titleSuggestion ?? "", max: 12 },
      { name: "facebook", text: `${w.facebook}\n${w.facebookAsk}`, max: 160, opens: true },
      { name: "instagram", text: `${w.instagram}\n${w.instagramAsk}`, max: 80, opens: true },
      { name: "linkedin", text: `${w.linkedin}\n${w.linkedinAsk}`, max: 190, opens: true },
      { name: "emailSubject", text: w.emailSubject, max: 20 },
      { name: "email", text: `${w.email}\n${w.emailAsk}`, max: 150, opens: true },
      { name: "bulletin", text: w.bulletin, max: 60, opens: true },
    ],
    source,
  );
}

export function missInExtra(text: string, source: Source, request: string): Miss | null {
  return missIn([{ name: "The piece", text, max: 300 }], source, request);
}
