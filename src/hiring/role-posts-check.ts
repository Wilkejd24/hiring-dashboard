import * as z from "zod";
import { LISTING_HOOK_MAX_LENGTH } from "./model";
import { WRITTEN_PIECES, type WrittenPiece, type WrittenText } from "./role-posts-model";

/**
 * The check of the model's answer, piece by piece: what can safely be repaired
 * is, then the shape and the house rules. A miss names the reason, which is
 * sent back to the model once; a piece that misses twice keeps the text built
 * by code. Links and addresses are never accepted (code adds them).
 */

/** Safe repairs: em dashes, exclamation points, emoji and bold marks. */
function repair(text: string): string {
  return text
    .replace(/\s*[—―]\s*/g, ", ")
    .replace(/([?.])!+|!+([?.])/g, "$1$2")
    .replace(/!+/g, ".")
    .replace(/[^\S\n]*[\p{Extended_Pictographic}\uFE0F\u200D]+/gu, "")
    .replace(/\*\*/g, "")
    .trim();
}

const field = (max: number) => z.string().max(max).transform(repair).pipe(z.string().min(1));
const bullet = field(400).transform((t) => t.replace(/^[-*•]\s+/, "").replace(/\s*\n\s*/g, " "));

const shapes = {
  kit: z.object({
    opening: field(1200),
    church: field(800),
    duties: z.array(bullet).min(1).max(25),
    lookingFor: z.array(bullet).min(1).max(25),
    // A bad suggestion is just left out.
    titleSuggestion: field(80).nullable().catch(null),
  }),
  summary: z.object({ summary: field(400) }),
  hook: z.object({ hook: field(400).transform((t) => t.replace(/\s+/g, " ")) }),
  facebook: z.object({ facebook: field(1500), facebookAsk: field(300) }),
  instagram: z.object({ instagram: field(800), instagramAsk: field(200) }),
  linkedin: z.object({ linkedin: field(2000), linkedinAsk: field(300) }),
  email: z.object({ emailSubject: field(150), email: field(2000), emailAsk: field(300) }),
  bulletin: z.object({ bulletin: field(600) }),
};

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
  /** Already on the card beside the hook, so the hook doesn't repeat them. */
  card: { title: string; town: string };
};

export type Miss = { code: "bad_draft" | "wrong_pay"; reason: string };

type Piece = {
  name: string;
  text: string;
  max: number;
  /** Its first line must not be a stock opener. */
  opens?: boolean;
  /** The line on the `/jobs` card: short, and without what the card already says. */
  card?: boolean;
};

function missIn({ name, text, max, opens, card }: Piece, source: Source, request = ""): Miss | null {
  const page = source.page.toLowerCase();
  const pay = [...source.payAmounts, ...moneyAmounts(source.page)];
  const known = new Set([...numbers(source.page), ...numbers(request), ...source.payAmounts.map(String)]);
  const bad = (reason: string): Miss => ({ code: "bad_draft", reason });
  if (NOT_PLAIN.test(text) || ADDRESS.test(text)) return bad(`${name} has a link, address, markup or hashtag. Write plain words only.`);
  const stock = [...text.matchAll(STOCK)].find((m) => !page.includes(m[0].toLowerCase()));
  if (stock) return bad(`${name} uses the stock phrase "${stock[0]}". Say it plainly.`);
  if (moneyAmounts(text).some((n) => !pay.includes(n))) return { code: "wrong_pay", reason: `${name} states a pay figure that isn't the job's. Leave pay out.` };
  const unknown = numbers(text.replace(MONEY, " ")).find((n) => !known.has(n));
  if (unknown) return bad(`${name} has the number ${unknown}, which isn't on the job page.`);
  if (words(text) > max) return bad(`${name} is too long: keep it under ${max} words.`);
  if (card) {
    if (text.length > LISTING_HOOK_MAX_LENGTH) return bad(`${name} is too long: keep it under ${LISTING_HOOK_MAX_LENGTH} characters.`);
    const said = [source.card.title, source.card.town].find((s) => text.toLowerCase().includes(s.toLowerCase()));
    if (said || moneyAmounts(text).length) return bad(`${name} repeats the job title, the town or the pay, which are already on the card. Leave them out.`);
  }
  // The reader is the candidate: a piece that describes them from outside isn't talking to them.
  const outside = /\b(this person|(?:the|an) ideal candidate|the (?:right|successful) candidate)\b/i.exec(text);
  if (outside) return bad(`${name} says "${outside[0]}". Talk to the reader as "you".`);
  if (opens) {
    const first = text.trim().toLowerCase().replace(/\u2019/g, "'");
    if (/^["“]?(we're|we are) (now )?(hiring|looking for)\b/.test(first) || source.church.some((c) => first.startsWith(c.toLowerCase()))) {
      return bad(`${name} opens with "we're hiring", "we are looking for" or the church's name. Open with the person, a question, or the job page's own best line.`);
    }
  }
  return null;
}

/** What the house rules read of each piece, and its word limit. */
const rules = (w: WrittenText): Record<WrittenPiece, Piece> => ({
  kit: { name: "The description", text: [w.opening, w.church, ...w.duties, ...w.lookingFor, w.titleSuggestion ?? ""].join("\n"), max: 600, opens: true },
  summary: { name: "summary", text: w.summary, max: 70 },
  hook: { name: "hook", text: w.hook, max: 30, card: true },
  facebook: { name: "facebook", text: `${w.facebook}\n${w.facebookAsk}`, max: 160, opens: true },
  instagram: { name: "instagram", text: `${w.instagram}\n${w.instagramAsk}`, max: 80, opens: true },
  linkedin: { name: "linkedin", text: `${w.linkedin}\n${w.linkedinAsk}`, max: 190, opens: true },
  email: { name: "email", text: `${w.emailSubject}\n${w.email}\n${w.emailAsk}`, max: 170 },
  bulletin: { name: "bulletin", text: w.bulletin, max: 60, opens: true },
});

const BLANK: WrittenText = {
  opening: "",
  church: "",
  duties: [],
  lookingFor: [],
  summary: "",
  hook: "",
  titleSuggestion: null,
  facebook: "",
  facebookAsk: "",
  instagram: "",
  instagramAsk: "",
  linkedin: "",
  linkedinAsk: "",
  emailSubject: "",
  email: "",
  emailAsk: "",
  bulletin: "",
};

export type Draft = { written: WrittenText; misses: Map<WrittenPiece, Miss> };

export function checkDraft(answer: unknown, source: Source): Draft {
  let written = BLANK;
  const misses = new Map<WrittenPiece, Miss>();
  for (const piece of WRITTEN_PIECES) {
    const parsed = shapes[piece].safeParse(answer);
    const filled = parsed.success ? ({ ...BLANK, ...parsed.data } as WrittenText) : null;
    const miss: Miss | null = filled ? missIn(rules(filled)[piece], source) : { code: "bad_draft", reason: `The ${piece} fields are missing or far too long.` };
    if (miss) misses.set(piece, miss);
    else written = { ...written, ...parsed.data };
  }
  return { written, misses };
}

/** The answer's fields for some pieces, to ask for those alone. */
export function pieceFields(pieces: WrittenPiece[]): string[] {
  return pieces.flatMap((p) => Object.keys(shapes[p].shape));
}

/** The first answer, with each piece it got wrong taken from the retry where that one is right. */
export function mergeDrafts(first: Draft, retry: Draft): Draft {
  let written = first.written;
  const misses = new Map(first.misses);
  for (const piece of first.misses.keys()) {
    const miss = retry.misses.get(piece);
    if (miss) {
      misses.set(piece, miss);
      continue;
    }
    written = { ...written, ...Object.fromEntries(pieceFields([piece]).map((k) => [k, retry.written[k as keyof WrittenText]])) };
    misses.delete(piece);
  }
  return { written, misses };
}

export function missInExtra(text: string, source: Source, request: string): Miss | null {
  return missIn({ name: "The piece", text, max: 300 }, source, request);
}
