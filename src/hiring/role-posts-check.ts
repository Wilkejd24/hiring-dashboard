import * as z from "zod";
import type { WrittenText } from "./role-posts-model";

/**
 * The strict check of the model's answer. Anything that fails refuses the whole
 * draft, and the page keeps the text built by code. Links are never accepted
 * (code adds them), and a dollar amount must be the role's pay or one the job
 * page itself states.
 */

const ONLY_TEXT = /(https?:\/\/|www\.|\]\(|<[a-z!/]|[\p{Extended_Pictographic}]|(^|\s)#[\p{L}\p{N}_]+)/iu;

const clean = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((t) => !ONLY_TEXT.test(t), { error: "not_plain" })
    // House style: no em dashes.
    .transform((t) => t.replace(/\s*[—―]\s*/g, ", "));

const bullet = clean(400).transform((t) => t.replace(/^[-*•]\s+/, "").replace(/\s*\n\s*/g, " "));

export const writtenSchema = z.object({
  opening: clean(600),
  church: clean(800),
  duties: z.array(bullet).min(1).max(25),
  lookingFor: z.array(bullet).min(1).max(25),
  summary: clean(400),
  titleSuggestion: z.union([clean(80), z.literal("").transform(() => null), z.null()]),
  social: clean(1200),
  email: clean(2000),
  bulletin: clean(600),
});

export const otherSchema = z.object({ text: clean(3000) });

/** Every money amount in the text, in dollars: "$52,000", "$52k", "52,000 dollars", "$18.50". */
export function moneyAmounts(text: string): number[] {
  const out: number[] = [];
  const re = /\$\s?(\d[\d,]*(?:\.\d+)?)(\s?(?:k\b|thousand\b))?|\b(\d[\d,]*(?:\.\d+)?)(\s?k)?\s+dollars\b/gi;
  for (const m of text.matchAll(re)) {
    const n = Number((m[1] ?? m[3]).replace(/,/g, ""));
    out.push(m[2] || m[4] ? n * 1000 : n);
  }
  return out;
}

export function amountsMatch(texts: string[], allowed: number[]): boolean {
  return texts.every((t) => moneyAmounts(t).every((n) => allowed.includes(n)));
}

export function writtenTexts(w: WrittenText): string[] {
  return [w.opening, w.church, ...w.duties, ...w.lookingFor, w.summary, w.titleSuggestion ?? "", w.social, w.email, w.bulletin];
}
