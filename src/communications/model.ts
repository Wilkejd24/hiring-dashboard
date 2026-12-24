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
  level: number;
  when: "event" | "ongoing";
  eventDate: string;
  eventTime: string;
  startDate: string;
  weeks: string;
  ownerId: string;
  audience: string;
  notes: string;
};

/* Story 22.3: a staff member asking for something. */

/** The church's notice for promotion: a closer date still goes through, with a kind word. */
export const NOTICE_WEEKS = 6;
export const WHAT_MAX = TITLE_MAX;
export const REQUEST_NOTE_MAX = 1000;
export const REASON_MAX = 500;

export type RequestInput = {
  what: string;
  audience: string;
  when: "date" | "unsure";
  date: string;
  note: string;
};

export type RequestState = "new" | "accepted" | "declined";

/** What the asker reads. `removed`: it was put on the plan and the item has since been deleted. */
export type RequestStatus = "sent" | "planned" | "removed" | "declined";

export const REQUEST_STATUS_WORDS: Record<RequestStatus, string> = {
  sent: "Sent",
  planned: "On the plan",
  removed: "Taken off the plan",
  declined: "Not this time",
};
