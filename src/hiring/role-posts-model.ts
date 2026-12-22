/**
 * The AI-written posting kit and posts: the shapes, and how the model's words
 * become the texts on the boards page. Pure (no database, no SDK), so the page
 * can use it in the browser. Pay, apply-by and links are always added here
 * from the role's own fields, never taken from the model.
 */

/** The pieces a person can copy, edit and ask for again. */
export const POST_PIECES = ["kit", "summary", "facebook", "email", "bulletin", "extra"] as const;
export type PostPiece = (typeof POST_PIECES)[number];

/** What one run writes, as validated from the model's answer. */
export type WrittenText = {
  opening: string;
  church: string;
  duties: string[];
  lookingFor: string[];
  summary: string;
  /** Only when the real title would be unclear to an outsider. */
  titleSuggestion: string | null;
  social: string;
  email: string;
  bulletin: string;
};

export type WrittenPosts = WrittenText & {
  /** The one more post a person asked for in "Write something else". */
  extra: { request: string; text: string; hash: string } | null;
};

export type PostEdits = Partial<Record<PostPiece, { text: string; hash: string }>>;

export const PIECE_TEXT_MAX = 8000;
export const OTHER_REQUEST_MAX = 300;

/** The kit's description as Markdown: the same kind of text as the job page's. */
export function kitMarkdown(w: WrittenText, howToApply: string): string {
  const list = (items: string[]) => items.map((i) => `- ${i}`).join("\n");
  return [
    w.opening,
    w.church ? `## About the church\n\n${w.church}` : "",
    w.duties.length ? `## What you'll do\n\n${list(w.duties)}` : "",
    w.lookingFor.length ? `## Who we're looking for\n\n${list(w.lookingFor)}` : "",
    howToApply,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export type ComposeFields = {
  /** Formatted as on the job page ("$52,000 a year"), or null. */
  pay: string | null;
  applyBy: string | null;
  /** The tagged apply link for this piece. */
  link: string;
};

const lines = (...parts: (string | null)[]) => parts.filter(Boolean).join("\n");
const paragraphs = (...parts: (string | null)[]) => parts.filter(Boolean).join("\n\n");
const facts = (f: ComposeFields) => [f.pay ? `Pay: ${f.pay}.` : null, f.applyBy ? `Apply by ${f.applyBy}.` : null];

export function howToApply(f: ComposeFields): string {
  return paragraphs("## Pay and how to apply", ...facts(f), `Apply online: ${f.link}`);
}

export function composeSocial(body: string, f: ComposeFields): string {
  return paragraphs(body, lines(...facts(f)), `Read more and apply: ${f.link}`);
}

export function composeEmail(body: string, f: ComposeFields): string {
  return paragraphs("Hello,", body, lines(...facts(f)), `The full description and application are here:\n${f.link}`, "Thank you, and blessings,");
}

export function composeBulletin(body: string, f: ComposeFields): string {
  return lines([body, ...facts(f)].filter(Boolean).join(" "), `Apply: ${f.link}`);
}

export function composeExtra(body: string, f: ComposeFields): string {
  return paragraphs(body, `Read more and apply: ${f.link}`);
}
