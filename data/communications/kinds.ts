/** Story 22.16: the eight kinds of request, in the table's order. Each is one `need` of the answers. Pure. */

export const NEEDS = ["tell", "design", "signup", "video", "print", "web", "event", "other"] as const;
export type Need = (typeof NEEDS)[number];

export type Kind = { need: Need; name: string; line: string; icon: "palette" | "megaphone" | "clipboard-check" | "video" | "printer" | "globe" | "calendar-days" | "ellipsis" };

export const KINDS: readonly Kind[] = [
  { need: "design", name: "Graphic design", line: "Something new, a change, or a template you fill in.", icon: "palette" },
  { need: "tell", name: "Promotion", line: "Tell people: email, slides, stage or social.", icon: "megaphone" },
  { need: "signup", name: "Sign-up", line: "Let people sign up for something.", icon: "clipboard-check" },
  { need: "video", name: "Video", line: "A short opener, a story or a promo.", icon: "video" },
  { need: "print", name: "Printing", line: "Copies of something already designed.", icon: "printer" },
  { need: "web", name: "Website change", line: "Fix or add something on our website.", icon: "globe" },
  { need: "event", name: "Big event", line: "Easter, VBS or anything that needs several of these. We meet first.", icon: "calendar-days" },
  { need: "other", name: "Something else", line: "Anything that doesn’t fit above.", icon: "ellipsis" },
];

export const kindOf = (need: Need): Kind => KINDS.find((k) => k.need === need)!;

export const NEED_LABELS = Object.fromEntries(KINDS.map((k) => [k.need, k.name])) as Record<Need, string>;

/** These are a request by themselves: nothing is added to them on the form. */
export const ALONE: readonly Need[] = ["event", "other"];
/** What “Need something else for this too?” can add. */
export const ADDABLE: readonly Need[] = ["design", "tell", "signup", "video", "print", "web"];

/** The needs of the form before this one, with the words it gave them. */
export const OLDER_NEEDS = ["tell", "design", "signup", "video", "other"] as const satisfies readonly Need[];
export const OLDER_LABELS: Record<(typeof OLDER_NEEDS)[number], string> = { tell: "Tell people about it", design: "Design something", signup: "Let people sign up", video: "Make a video", other: "Something else" };
