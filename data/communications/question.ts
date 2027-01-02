/** What a question of the request form is. Shared by the server and the browser. Pure; no database here. */

/** `alone`: picking it clears the others, and picking another clears it. */
export type Option = { id: string; label: string; alone?: boolean };

export type TextKey =
  | "why" | "action" | "cost" | "contact" | "tellFrom"
  | "size" | "made" | "seen" | "words" | "dims" | "links" | "designBy" | "designWhy"
  | "pieceOther" | "make" | "app" | "fills" | "varies" | "fix" | "about" | "wordsFinal" | "photos"
  | "closes" | "spots" | "askThem"
  | "videoKind" | "video" | "videoBy"
  | "other" | "otherBy";
export type ListKey = "used" | "look" | "pieces" | "paper";

export type RequestWhen = "date" | "unsure" | "none";

/** The answers so far, as far as what is asked depends on them. */
export type Given = { when: RequestWhen; text: Partial<Record<TextKey, string>>; lists: Partial<Record<ListKey, string[]>> };

export type Question = {
  /** No longer asked (story 22.13). An answer already given is still read, shown and kept. */
  retired?: boolean;
  label: string;
  /** After the label, in a lighter voice. */
  aside?: string;
  /** Under the label: how to think about it. */
  hint?: string;
  example?: string;
  /** What to say when it is left empty. No line: it may be. */
  needed?: string;
  /** Asked only when there is no event date to work back from. */
  noDate?: boolean;
  /** Asked only when the other answers call for it. */
  asked?: (given: Given) => boolean;
  /** Shown picked while nothing is, and kept when nothing is sent. */
  fallback?: string;
} & ({ kind: "line" | "lines" | "day" | "one"; key: TextKey; options?: Option[] } | { kind: "many"; key: ListKey; options: Option[]; most?: number });

export const LINE_MAX = 200;
export const LINES_MAX = 1000;

export const same = (...labels: string[]): Option[] => labels.map((label) => ({ id: label, label }));
