/**
 * The AI-written posting kit and posts: the shapes, and how the model's words
 * become the texts on the boards page. Pure (no database, no SDK), so the page
 * can use it in the browser. Pay, apply-by and links are always added here
 * from the role's own fields, never taken from the model.
 */

/** The pieces a person can copy, edit and ask for again. */
export const POST_PIECES = ["kit", "summary", "facebook", "instagram", "linkedin", "email", "bulletin", "extra"] as const;
export type PostPiece = (typeof POST_PIECES)[number];

/** The pieces one run writes, each checked and refused on its own. */
export const WRITTEN_PIECES = ["kit", "summary", "hook", "facebook", "instagram", "linkedin", "email", "bulletin"] as const;
export type WrittenPiece = (typeof WRITTEN_PIECES)[number];

/** What one run writes, as validated from the model's answer. */
export type WrittenText = {
  opening: string;
  church: string;
  duties: string[];
  lookingFor: string[];
  summary: string;
  /** The line under the job title on `/jobs`, used when the role has none of its own. */
  hook: string;
  /** Only when the real title would be unclear to an outsider. */
  titleSuggestion: string | null;
  /** Each post is the words and then its one ask; code puts the facts and the link between them. */
  facebook: string;
  facebookAsk: string;
  instagram: string;
  instagramAsk: string;
  linkedin: string;
  linkedinAsk: string;
  emailSubject: string;
  email: string;
  emailAsk: string;
  bulletin: string;
};

export type WrittenPosts = WrittenText & {
  /** Pieces refused twice: their fields are empty and the text built by code shows. */
  missing?: WrittenPiece[];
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
    w.duties.length ? `## What you'll get to do\n\n${list(w.duties)}` : "",
    w.lookingFor.length ? `## You might be the one if\n\n${list(w.lookingFor)}` : "",
    w.church ? `## Why here\n\n${w.church}` : "",
    howToApply,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export type ComposeFields = {
  title: string;
  church: string;
  /** The role's location, "Lemont, IL". */
  location: string;
  jobType: string | null;
  /** Formatted as on the job page ("$52,000 a year"), or null. */
  pay: string | null;
  applyBy: string | null;
  /** The tagged apply link for this piece. */
  link: string;
};

const lines = (...parts: (string | null)[]) => parts.filter(Boolean).join("\n");
const paragraphs = (...parts: (string | null)[]) => parts.filter(Boolean).join("\n\n");
const deadline = (f: ComposeFields) => (f.applyBy ? `Apply by ${f.applyBy}.` : null);
const facts = (f: ComposeFields) => [f.pay ? `Pay: ${f.pay}.` : null, deadline(f)];

export function howToApply(f: ComposeFields): string {
  return paragraphs("## Pay and how to apply", ...facts(f), `Apply online: ${f.link}`);
}

export function composeFacebook(body: string, ask: string, f: ComposeFields): string {
  const role = [f.title, f.jobType?.toLowerCase(), f.pay].filter(Boolean).join(", ");
  return paragraphs(body, lines(role, `${f.church}, ${f.location}`, deadline(f)), `See the full job and apply: ${f.link}`, ask);
}

/** A caption can't hold a live link, so `f.link` is the short address of the openings. */
export function composeInstagram(body: string, ask: string, f: ComposeFields): string {
  return paragraphs(body, lines([f.pay ? `${f.pay}.` : null, `${f.location}.`].filter(Boolean).join(" "), deadline(f)), lines(`Apply at ${f.link}`, ask));
}

export function composeLinkedin(body: string, ask: string, f: ComposeFields): string {
  return paragraphs(body, lines(f.pay ? `Pay is ${f.pay}.` : null, deadline(f)), `Full description and application: ${f.link}`, ask);
}

export function composeEmail(subject: string, body: string, ask: string, f: ComposeFields): string {
  const before = [f.pay ? `It pays ${f.pay}.` : null, deadline(f), "Everything else is here:"].filter(Boolean).join(" ");
  return paragraphs(`Subject: ${subject}`, "Hi [name],", body, `${before}\n${f.link}`, ask, "Thank you,\n[your name]");
}

export function composeBulletin(body: string, f: ComposeFields): string {
  const send = `Read more at ${f.link}. And please pray with us as we look.`;
  return lines([body, ...facts(f)].filter(Boolean).join(" "), send);
}

export function composeExtra(body: string, f: ComposeFields): string {
  return paragraphs(body, `Read more and apply: ${f.link}`);
}
