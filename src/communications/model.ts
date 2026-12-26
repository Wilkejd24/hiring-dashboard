import type { AttachmentsInput } from "./attachment-model";
import type { Answers, RequestWhen } from "./request";

/** Words and shapes shared by the server and the browser (epic 22). No database here. */

export const communicationsOpenTo = ["nobody", "admins", "everyone"] as const;
export type CommunicationsOpenTo = (typeof communicationsOpenTo)[number];

export const LEVELS = [1, 2, 3, 4, 5] as const;
export type Level = (typeof LEVELS)[number];

export const LEVEL_NAMES: Record<Level, { name: string; line: string }> = {
  1: { name: "Most of the church", line: "Impacts nearly everyone." },
  2: { name: "Core next steps", line: "The main ways to take a next step." },
  3: { name: "Next Gen", line: "Kids, students and their families." },
  4: { name: "Ministries and groups", line: "One ministry or group." },
  5: { name: "Single events", line: "A one-off event." },
};

export const PLACE_ICONS = ["mic", "mail", "monitor", "share", "globe", "church", "printer"] as const;
export type PlaceIcon = (typeof PLACE_ICONS)[number];

export type ItemPlaceState = "to_do" | "ready";

export type PlaceRule = {
  id: string;
  name: string;
  columnName: string;
  icon: PlaceIcon;
  /** 0 Sunday to 6 Saturday; null: no day of its own (a ready-by day). */
  weekday: number | null;
  spots: number | null;
  position: number;
  inUse: boolean;
  firstOnly: boolean;
  insteadOf: string | null;
  weeks: Partial<Record<Level, number>>;
};

export type Timing = { kind: "event"; date: string } | { kind: "ongoing"; start: string; weeks: number };

export const TITLE_MAX = 80;
export const AUDIENCE_MAX = 120;
export const TIME_MAX = 30;
export const NOTES_MAX = 2000;
export const DETAIL_MAX = 80;
export const PLACE_NAME_MAX = 40;
export const DESIGN_URL_MAX = 300;
export const WEEKS_MAX = 52;

export type ItemInput = {
  title: string;
  /** Null for something added straight to the plan, which has no days of its own to fill. */
  level: number | null;
  when: "event" | "ongoing";
  eventDate: string;
  eventTime: string;
  startDate: string;
  weeks: string;
  ownerId: string;
  audience: string;
  notes: string;
  /** For something added straight to the plan: the event it is for, or "". */
  eventId?: string;
};

/** Story 22.11: something put straight on the plan by the people who handle it. */
export type AddInput = {
  title: string;
  places: { placeId: string; days: string[] }[];
  /** What it should say. */
  notes: string;
  audience: string;
  eventId: string;
};

/** An event something can be for. */
export type EventChoice = { id: string; name: string; day: string };

/* Story 22.3: a staff member asking for something. */

export const WHAT_MAX = TITLE_MAX;
export const REQUEST_NOTE_MAX = 1000;
export const REASON_MAX = 500;

export type RequestInput = {
  what: string;
  audience: string;
  when: RequestWhen;
  date: string;
  /** Only on requests from before story 22.5, which had one note. */
  note: string;
  answers: Answers;
  /** Who asked, when someone who handles requests writes it down for them. Empty: the person signed in. */
  askedBy: string;
  /** Story 22.9: the Planning Center event it was started from. */
  eventId?: string;
  /** Story 22.13. A form left open from before it sends none. */
  attachments?: AttachmentsInput;
};

export type RequestState = "new" | "accepted" | "declined";

/** What the asker reads. `asked`: we have a question. `removed`: it was on the plan and the item has since been deleted. */
export type RequestStatus = "sent" | "asked" | "planned" | "removed" | "declined";

export const REQUEST_STATUS_WORDS: Record<RequestStatus, string> = {
  sent: "Sent",
  asked: "We have a question",
  planned: "Yes",
  removed: "Taken off the plan",
  declined: "Not this time",
};
