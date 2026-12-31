/** Story 22.14: the things a person can ask to have made, and what each one means for the job. Pure. */

export type DesignKind = "event" | "series" | "shirts" | "booklet" | "big";
export type PieceId = "slides" | "social" | "signup" | "flyer" | "sign" | "calendar" | "booklet" | "shirts" | "logo" | "series" | "else";

export type Piece = {
  id: PieceId;
  label: string;
  /** The kind of job it is, for how long it takes. */
  kind: DesignKind;
  /** It is on paper or a sign, so its size is asked. */
  paper?: boolean;
  /** Printed with bleeds, as a PDF. */
  print?: boolean;
  /** The one size the brief can name for it. No other is guessed. */
  size?: "1920x1080" | "1080x1080 square";
  /** The places on the plan that wait for it. */
  waits?: ("monitor" | "share")[];
};

export const PIECES: Piece[] = [
  { id: "slides", label: "Slides", kind: "event", size: "1920x1080", waits: ["monitor"] },
  { id: "social", label: "Social media picture", kind: "event", size: "1080x1080 square", waits: ["share"] },
  { id: "signup", label: "Sign-up page picture", kind: "event" },
  { id: "flyer", label: "Flyer, poster or card", kind: "event", paper: true, print: true },
  { id: "sign", label: "Sign or banner", kind: "event", paper: true, print: true },
  { id: "calendar", label: "Calendar or schedule", kind: "event", paper: true, print: true },
  { id: "booklet", label: "Brochure or booklet", kind: "booklet", paper: true, print: true },
  { id: "shirts", label: "Shirts or giveaways", kind: "shirts" },
  { id: "logo", label: "Logo", kind: "series" },
  { id: "series", label: "Sermon series look", kind: "series" },
  { id: "else", label: "Something else", kind: "event", paper: true, waits: ["monitor", "share"] },
];

/** The pieces picked, in the list's order. */
export const piecesOf = (picked: unknown): Piece[] => (Array.isArray(picked) ? PIECES.filter((p) => picked.includes(p.id)) : []);
