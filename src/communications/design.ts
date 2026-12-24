import { addDays, longDay, monthDay, weekdayOf } from "./days";
import type { PlaceIcon } from "./model";

/**
 * Story 22.2: design work, its dates and its brief. Pure, shared by the server and the browser. The brief's questions
 * are the design team's own, in their order. Nothing here names them or their website.
 */

export const DESIGN_STATES = ["to_send", "with_design", "draft_back", "approved"] as const;
export type DesignState = (typeof DESIGN_STATES)[number];
export const DESIGN_STATE_NAMES: Record<DesignState, string> = { to_send: "To send", with_design: "With design", draft_back: "Draft back", approved: "Approved" };

export const SIZES = [
  "1920x1080",
  "1280x720",
  "1080x1920 story",
  "1080x1080 square",
  "1920x692 web banner",
  "820x360 Facebook cover",
  "Letter portrait",
  "Letter landscape",
  "Tabloid portrait",
  "Tabloid landscape",
  "4x6 postcard",
  "6x4 postcard",
  "In the content area",
  "4K",
  "Lower third",
  "Background slide",
  "Bumper video",
  "1080x1350 Instagram post",
] as const;
export const FILE_TYPES = [".jpg", ".png", ".pdf", "Adobe", "MP4"] as const;

export const BRIEF_TEXT_MAX = 2000;

export type BriefValues = {
  title: string;
  finalized: boolean | null;
  content: string;
  firstDraftOn: string;
  finalOn: string;
  sizes: string[];
  bleeds: boolean;
  audience: string;
  inspiration: string;
  description: string;
  fileTypes: string[];
  stockPhotos: boolean | null;
};

/** What the portal can fill; the rest only a person knows. */
export const FILLED = ["title", "content", "firstDraftOn", "finalOn", "sizes", "bleeds", "audience", "fileTypes"] as const;
export type FilledKey = (typeof FILLED)[number];
export type FilledValues = Pick<BriefValues, FilledKey>;

export const BRIEF_NAMES: Record<keyof BriefValues, string> = {
  title: "Title",
  finalized: "Is the text final?",
  content: "Content",
  firstDraftOn: "First draft",
  finalOn: "Final due date",
  sizes: "Sizes",
  bleeds: "Print bleeds",
  audience: "Target audience",
  inspiration: "Designs you like",
  description: "What are you looking for?",
  fileTypes: "File types",
  stockPhotos: "Do you need stock photos?",
};

export const isWorkday = (day: string): boolean => {
  const d = weekdayOf(day);
  return d !== 0 && d !== 6;
};

/** `n` working days after (or before, when negative) a day. Weekends do not count. */
export function addWorkdays(day: string, n: number): string {
  let at = day;
  for (let left = Math.abs(n); left > 0; ) {
    at = addDays(at, Math.sign(n));
    if (isWorkday(at)) left--;
  }
  return at;
}

export type DesignDates = { sendBy: string; firstDraftOn: string; finalOn: string };

/** Working back from the first day a design piece goes out: final the working day before, first draft 2 earlier, send 3 before that. */
export function backFrom(firstOut: string): DesignDates {
  const finalOn = addWorkdays(firstOut, -1);
  const firstDraftOn = addWorkdays(finalOn, -2);
  return { sendBy: addWorkdays(firstDraftOn, -3), firstDraftOn, finalOn };
}

/** The same, and when it is already too late, the earliest honest dates from today: never a day in the past. */
export function designDates(firstOut: string, today: string): DesignDates & { tooLate: boolean } {
  const usual = backFrom(firstOut);
  if (usual.sendBy >= today) return { ...usual, tooLate: false };
  const sendBy = isWorkday(today) ? today : addWorkdays(today, 1);
  const firstDraftOn = addWorkdays(sendBy, 3);
  return { sendBy, firstDraftOn, finalOn: addWorkdays(firstDraftOn, 2), tooLate: true };
}

export type Piece = { icon: PlaceIcon; name: string; detail: string };

export type BriefItem = { title: string; audience: string; eventDate: string | null; eventTime: string | null; ongoingStart: string | null };

const SIZE_OF: Record<PlaceIcon, (typeof SIZES)[number]> = {
  mic: "1920x1080",
  mail: "1920x1080",
  monitor: "1920x1080",
  share: "1080x1080 square",
  globe: "1920x692 web banner",
  church: "1920x1080",
  printer: "4x6 postcard",
};

const unique = <T>(all: T[]) => [...new Set(all)];

/** What the portal knows, from the item and the places that need design. Notes are private and never copied in. */
export function fillBrief(item: BriefItem, pieces: Piece[], dates: DesignDates): FilledValues {
  const when = item.eventDate ? [longDay(item.eventDate), item.eventTime].filter(Boolean).join(", ") : `Starting ${monthDay(item.ongoingStart!)}`;
  const details = pieces.filter((p) => p.detail).map((p) => `${p.name}: ${p.detail}`);
  const sizes = new Set<string>(pieces.map((p) => SIZE_OF[p.icon]));
  return {
    title: item.title,
    content: [item.title, when, ...details].join("\n"),
    firstDraftOn: dates.firstDraftOn,
    finalOn: dates.finalOn,
    sizes: SIZES.filter((s) => sizes.has(s)),
    bleeds: pieces.some((p) => p.icon === "printer"),
    audience: item.audience,
    fileTypes: FILE_TYPES.filter((t) => unique(pieces.map((p) => (p.icon === "printer" ? ".pdf" : ".jpg"))).includes(t as ".jpg" | ".pdf")),
  };
}

export const blankBrief = (filled: FilledValues): BriefValues => ({ ...filled, finalized: null, inspiration: "", description: "", stockPhotos: null });

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The filled fields that differ from what the item says now and that no person has changed. */
export const refreshable = (values: BriefValues, touched: readonly string[], fresh: FilledValues): FilledKey[] =>
  FILLED.filter((key) => !touched.includes(key) && !same(values[key], fresh[key]));

/** Fills again what a person has not touched. A person's words are never written over. */
export function refreshBrief(values: BriefValues, touched: readonly string[], fresh: FilledValues): BriefValues {
  return { ...values, ...Object.fromEntries(refreshable(values, touched, fresh).map((key) => [key, fresh[key]])) };
}

/** The fields a save changed, added to those changed before. */
export const touchedBy = (before: BriefValues, after: BriefValues, touched: readonly string[]): string[] =>
  unique([...touched, ...(Object.keys(after) as (keyof BriefValues)[]).filter((k) => !same(before[k], after[k]))]);

/** What a place shows for its design work, while it is not ready. */
export type PlaceDesign = { state: DesignState; late: boolean };
