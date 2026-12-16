/**
 * How a stored assessment result reads on the staff candidate page. Pure: no
 * database, safe in client components. The forms store structured fields, but
 * older rows, imports and staff corrections can hold looser text ("Type 3",
 * "3w4", "d/i", "achiever, learner"), so every parser here is tolerant and
 * anything it cannot read is kept as the text as typed (`rest` / `raw`),
 * never an error and never dropped. Nothing here scores or ranks people.
 */
import { assessmentSummary, CLIFTON_THEMES, WORKING_GENIUS_GROUPS, WORKING_GENIUS_TYPES, type AssessmentFields, type AssessmentKey, type DiscStyle } from "./assessments";

/** Common names of the nine Enneagram types. */
export const ENNEAGRAM_NAMES: Record<number, string> = {
  1: "Reformer",
  2: "Helper",
  3: "Achiever",
  4: "Individualist",
  5: "Investigator",
  6: "Loyalist",
  7: "Enthusiast",
  8: "Challenger",
  9: "Peacemaker",
};

export const DISC_WORDS: Record<DiscStyle, string> = { D: "Dominance", I: "Influence", S: "Steadiness", C: "Conscientiousness" };
const DISC_BY_WORD: Record<string, DiscStyle> = {
  dominance: "D",
  dominant: "D",
  influence: "I",
  influencer: "I",
  steadiness: "S",
  steady: "S",
  conscientiousness: "C",
  conscientious: "C",
};

export type CliftonDomain = "Executing" | "Influencing" | "Relationship Building" | "Strategic Thinking";
const DOMAIN_THEMES: Record<CliftonDomain, readonly string[]> = {
  Executing: ["Achiever", "Arranger", "Belief", "Consistency", "Deliberative", "Discipline", "Focus", "Responsibility", "Restorative"],
  Influencing: ["Activator", "Command", "Communication", "Competition", "Maximizer", "Self-Assurance", "Significance", "Woo"],
  "Relationship Building": ["Adaptability", "Connectedness", "Developer", "Empathy", "Harmony", "Includer", "Individualization", "Positivity", "Relator"],
  "Strategic Thinking": ["Analytical", "Context", "Futuristic", "Ideation", "Intellection", "Learner", "Strategic"],
};
export function cliftonDomain(theme: string): CliftonDomain | null {
  for (const d of Object.keys(DOMAIN_THEMES) as CliftonDomain[]) if (DOMAIN_THEMES[d].includes(theme)) return d;
  return null;
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Splits typed list text on commas, semicolons, slashes, new lines, "and" and "&". */
export function splitList(input: string | string[] | null | undefined): string[] {
  const parts = Array.isArray(input) ? input : [input ?? ""];
  return parts
    .flatMap((p) => String(p).split(/[,;\n]+/))
    .map((p) => p.trim())
    .filter((p) => p !== "");
}

/** "Type 3", "3", "3w4", "3 w 4", "3 wing 4", "type 3 wing 4". Null when it is not a type 1–9 (or its wing is not a neighbour). */
export function parseEnneagram(input: string | number | null | undefined): { type: number; wing: number | null } | null {
  const text = String(input ?? "").trim();
  if (text.length > 40) return null;
  const m = /^(?:type\s*)?([1-9])\s*(?:(?:w|wing)\s*([1-9]))?$/i.exec(text);
  if (!m) return null;
  const type = Number(m[1]);
  const wing = m[2] ? Number(m[2]) : null;
  if (wing !== null && wing !== (type === 9 ? 1 : type + 1) && wing !== (type === 1 ? 9 : type - 1)) return null;
  return { type, wing };
}

/**
 * DISC letters in the order typed: "D/I", "di", "D, I", "Dominance / Influence", "High D".
 * Null when any piece is not D, I, S, C or one of their words ("DISC" alone is not a result).
 */
export function parseDisc(input: string | null | undefined): DiscStyle[] | null {
  const tokens = String(input ?? "")
    .slice(0, 200)
    .split(/[\s,;/&+\-]+/)
    .filter((t) => t !== "" && !["high", "style", "primary", "secondary", "and"].includes(t.toLowerCase()));
  if (tokens.length === 0) return null;
  const out: DiscStyle[] = [];
  for (const t of tokens) {
    const word = DISC_BY_WORD[t.toLowerCase()];
    // Letters run together ("DI", "sc"), except a few ordinary words ("is").
    const letters = word ? [word] : /^[disc]$/i.test(t) || (/^[disc]{2,3}$/i.test(t) && !["is", "dis", "sid", "sic", "ids"].includes(t.toLowerCase())) ? (t.toUpperCase().split("") as DiscStyle[]) : null;
    if (!letters) return null;
    for (const l of letters) if (!out.includes(l)) out.push(l);
  }
  return out.length > 0 && out.length <= 4 ? out : null;
}

const WG_BY_KEY = new Map<string, string>(WORKING_GENIUS_TYPES.map((t) => [squash(t), t]));
const CLIFTON_BY_KEY = new Map<string, string>(CLIFTON_THEMES.map((t) => [squash(t), t]));

/** Maps each typed item to its canonical name; items it does not know come back as typed in `rest`. */
function matchNames(input: string | string[] | null | undefined, known: Map<string, string>): { names: string[]; rest: string[] } {
  const names: string[] = [];
  const rest: string[] = [];
  for (const item of splitList(input)) {
    const cleaned = item.replace(/^\s*(?:#?\d{1,2}\s*[.):-]|#\d{1,2})\s*/, "").trim();
    const name = known.get(squash(cleaned));
    if (name) {
      if (!names.includes(name)) names.push(name);
    } else if (!rest.includes(item)) rest.push(item);
  }
  return { names, rest };
}
/** Working Genius types by name ("galvanizing, TENACITY"). */
export const parseWorkingGeniusList = (input: string | string[] | null | undefined) => matchNames(input, WG_BY_KEY);
/** CliftonStrengths themes by name, in the order typed; "1. Achiever" and "self assurance" are read. */
export const parseCliftonList = (input: string | string[] | null | undefined) => matchNames(input, CLIFTON_BY_KEY);

/** What a tile shows. `raw` is the text as typed when nothing in it could be read. */
export type TileModel =
  | { kind: "enneagram"; type: number; name: string; wing: number | null; wingName: string | null; rest: string[] }
  | { kind: "disc"; styles: { letter: DiscStyle; word: string; primary: boolean }[]; rest: string[] }
  | { kind: "working_genius"; rows: { group: (typeof WORKING_GENIUS_GROUPS)[number]; label: string; items: string[]; rest: string[] }[] }
  | { kind: "clifton"; themes: { rank: number; name: string; domain: CliftonDomain | null }[]; rest: string[] }
  | { kind: "other"; text: string }
  | { kind: "raw"; text: string };

export const WORKING_GENIUS_ROW_LABELS = { geniuses: "Geniuses", competencies: "Competencies", frustrations: "Frustrations" } as const;

const asText = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join(", ");
  if (typeof v === "object") return "";
  return String(v).trim();
};
const asList = (v: unknown): string[] => (Array.isArray(v) ? v.map(asText).filter(Boolean) : splitList(asText(v)));

/** Every stored value, as typed, for the fallback line. */
function rawOf(assessment: AssessmentKey, fields: AssessmentFields): string {
  try {
    const summary = assessmentSummary(assessment, fields);
    if (summary && !/\b(null|undefined)\b/.test(summary)) return summary;
  } catch {
    // Loosely typed stored values: fall through to the plain text below.
  }
  return Object.values(fields as Record<string, unknown>).map(asText).filter(Boolean).join(" · ");
}

/** Reads a stored result for display. Never throws; empty fields give null (nothing to show but notes/file). */
export function describeResult(assessment: AssessmentKey, fields: AssessmentFields | null | undefined, otherName?: string | null): TileModel | null {
  const f = (fields ?? {}) as Record<string, unknown>;
  const raw = rawOf(assessment, f);
  const fallback = (): TileModel | null => (raw ? { kind: "raw", text: raw } : null);

  switch (assessment) {
    case "enneagram": {
      const typeText = asText(f.type);
      const wingText = asText(f.wing);
      const plain = /^(?:type\s*)?([1-9])$/i.exec(typeText);
      const parsed = parseEnneagram(wingText && plain ? `${plain[1]}w${wingText}` : typeText);
      if (!parsed) return fallback();
      return { kind: "enneagram", type: parsed.type, name: ENNEAGRAM_NAMES[parsed.type], wing: parsed.wing, wingName: parsed.wing ? ENNEAGRAM_NAMES[parsed.wing] : null, rest: [] };
    }
    case "disc": {
      const primaryText = asText(f.primary);
      const all = [primaryText, asText(f.secondary)].filter(Boolean);
      if (all.length === 0) return null;
      const letters: DiscStyle[] = [];
      const rest: string[] = [];
      for (const part of all) {
        const parsed = parseDisc(part);
        if (!parsed) rest.push(part);
        else for (const l of parsed) if (!letters.includes(l)) letters.push(l);
      }
      if (letters.length === 0) return fallback();
      const firstPrimary = primaryText ? parseDisc(primaryText)?.[0] : undefined;
      return { kind: "disc", styles: letters.map((letter) => ({ letter, word: DISC_WORDS[letter], primary: letter === firstPrimary })), rest };
    }
    case "working_genius": {
      const rows = WORKING_GENIUS_GROUPS.map((group) => {
        const { names, rest } = parseWorkingGeniusList(asList(f[group]));
        return { group, label: WORKING_GENIUS_ROW_LABELS[group], items: names, rest };
      });
      return rows.some((r) => r.items.length || r.rest.length) ? { kind: "working_genius", rows } : null;
    }
    case "clifton_strengths": {
      const { names, rest } = parseCliftonList(asList(f.themes));
      if (names.length === 0 && rest.length === 0) return null;
      if (names.length === 0) return fallback();
      return { kind: "clifton", themes: names.map((name, i) => ({ rank: i + 1, name, domain: cliftonDomain(name) })), rest };
    }
    case "other": {
      const text = asText(f.result);
      return text ? { kind: "other", text } : null;
    }
  }
}

/** One or two plain sentences on what an assessment is, in our own words, for the "What's this?" toggle. */
export const ASSESSMENT_EXPLAINERS: Record<AssessmentKey, string> = {
  enneagram: "A personality model with nine types, each with its own core motivation and fear. A wing is the neighbouring type that adds a second flavour, so 3w4 is a Three leaning toward Four.",
  disc: "A model of behaviour style in four parts: Dominance (direct, decisive), Influence (outgoing, persuasive), Steadiness (patient, supportive) and Conscientiousness (careful, exact). Most people show a mix, and the first letter is usually the strongest.",
  working_genius: "Names the six kinds of work that make up a project: Wonder, Invention, Discernment, Galvanizing, Enablement and Tenacity. Two are a person's geniuses (energising), two are competencies (fine but tiring) and two are frustrations (draining).",
  clifton_strengths: "A ranking of 34 natural talent themes, grouped into four areas: Executing, Influencing, Relationship Building and Strategic Thinking. The top five are the themes the person says come most naturally.",
  other: "Another assessment the applicant chose to share, shown as they described it.",
};
