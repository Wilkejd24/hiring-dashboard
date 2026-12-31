import { addDays, weekdayOf } from "./days";
import { fillBrief, type BriefFrom, type BriefValues } from "./design-brief";
import { designKinds } from "./design-kinds";
import { piecesOf, type DesignKind } from "./design-pieces";
import type { PlaceIcon } from "./model";
import type { Answers } from "./request";

/**
 * Stories 22.2 and 22.7: design work and its dates. Pure, shared by the server and the browser.
 */

export { BRIEF_NAMES, BRIEF_TEXT_MAX, FILE_TYPES, fillBrief, SIZES, type BriefFrom, type BriefValues } from "./design-brief";

export const DESIGN_STATES = ["to_send", "with_design", "done"] as const;
export type DesignState = (typeof DESIGN_STATES)[number];
export const DESIGN_STATE_NAMES: Record<DesignState, string> = { to_send: "To send", with_design: "With the design team", done: "Done" };

export const isWorkday = (day: string): boolean => {
  const d = weekdayOf(day);
  return d !== 0 && d !== 6;
};

/** `n` working days after (or before, when negative) a day. Weekends do not count, nor whatever else `open` leaves out. */
export function addWorkdays(day: string, n: number, open: (day: string) => boolean = isWorkday): string {
  let at = day;
  for (let left = Math.abs(n); left > 0; ) {
    at = addDays(at, Math.sign(n));
    if (open(at)) left--;
  }
  return at;
}

/** The days the design team is closed besides weekends: the usual national holidays. */
function isHoliday(day: string): boolean {
  const md = day.slice(5), date = Number(day.slice(8)), weekday = weekdayOf(day);
  if (["01-01", "07-04", "12-25"].includes(md)) return true;
  if (md.startsWith("05-")) return weekday === 1 && date > 24;
  if (md.startsWith("09-")) return weekday === 1 && date <= 7;
  // Thanksgiving is the fourth Thursday; the day after is off too.
  return md.startsWith("11-") && ((weekday === 4 && date > 21 && date <= 28) || (weekday === 5 && date > 22 && date <= 29));
}
const isTeamDay = (day: string) => isWorkday(day) && !isHoliday(day);

/** The design team's working days from the brief to the final, by the kind of job; the last two in five are for changes. */
const TEAM_DAYS: Record<DesignKind, number> = { event: 5, series: 10, shirts: 5, booklet: 20, big: 25 };
export const teamDays = (kinds: readonly DesignKind[]) => {
  const all = Math.max(...kinds.map((kind) => TEAM_DAYS[kind]));
  const changes = Math.round(all * 0.4);
  return { draft: all - changes, changes };
};

export type DesignDates = { sendBy: string; firstDraftOn: string; finalOn: string };

/** Working back from the day the final is due; when that is too late, or no day is set, the earliest honest dates from today. */
export function designDates(finalOn: string | null, today: string, kinds: readonly DesignKind[] = ["event"]): DesignDates & { tooLate: boolean; usualSendBy: string | null } {
  const { draft, changes } = teamDays(kinds);
  let usualSendBy: string | null = null;
  if (finalOn) {
    const firstDraftOn = addWorkdays(finalOn, -changes, isTeamDay);
    usualSendBy = addWorkdays(firstDraftOn, -draft, isTeamDay);
    if (usualSendBy >= today) return { sendBy: usualSendBy, firstDraftOn, finalOn, tooLate: false, usualSendBy };
  }
  const sendBy = isTeamDay(today) ? today : addWorkdays(today, 1, isTeamDay);
  const firstDraftOn = addWorkdays(sendBy, draft, isTeamDay);
  return { sendBy, firstDraftOn, finalOn: addWorkdays(firstDraftOn, changes, isTeamDay), tooLate: finalOn !== null, usualSendBy };
}

/**
 * Story 22.15: what is kept beside an AI draft. `before` is the description from before the first draft, to put back;
 * gone once it was put back. `questions` are what a designer may still ask, with the answers typed.
 */
export type DraftQuestion = { question: string; answer: string };
export type StoredDraft = { before?: string; questions: DraftQuestion[] };
export const QUESTIONS_MAX = 3;
export const QUESTION_MAX = 140;

/** `placeIds`: only on work from before 22.7, which named its places. `touched`: what a person changed. */
/** `sentAt`: the moment it was marked sent (story 22.13), to count what was added since. */
export type StoredBrief = { placeIds?: string[]; values?: BriefValues; touched?: string[]; sentAt?: string; draft?: StoredDraft };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The fields a save changed, added to those changed before. */
export const touchedBy = (before: BriefValues, after: BriefValues, touched: readonly string[]): string[] => [
  ...new Set([...touched, ...(Object.keys(after) as (keyof BriefValues)[]).filter((k) => !same(before[k], after[k]))]),
];

export type Facts = "right" | "wrong";
export type DesignStored = { sentOn: string | null; firstDraftOn: string | null; finalOn: string | null; brief: StoredBrief; draftLink: string; facts: Facts | null; factsNote: string };

export type DesignNow = DesignDates & {
  state: DesignState;
  values: BriefValues;
  /** Too late for the usual dates; these are the earliest honest ones. */
  tooLate: boolean;
  /** The day to send it, then the day the final is due. Null once done, or when nothing says. */
  stepDay: string | null;
  late: boolean;
};

/** Where one design job is today, from what is stored (nothing, until someone touches it) and what the request says. */
export function designNow(stored: DesignStored | null, job: { dueOn: string | null; doneOn: string | null }, from: BriefFrom, today: string): DesignNow {
  const kinds = designKinds(from.answers);
  const honest = designDates(job.dueOn, today, kinds);
  const state: DesignState = job.doneOn ? "done" : stored?.sentOn ? "with_design" : "to_send";
  const values: BriefValues = { ...(stored?.brief.values ?? fillBrief(from, honest)) };
  const touched = stored?.brief.touched ?? [];
  let sendBy = honest.sendBy, stepDay: string | null = null;
  if (state === "to_send") {
    // Dates nobody typed follow the day, so none is ever in the past.
    for (const key of ["firstDraftOn", "finalOn"] as const) if (!touched.includes(key)) values[key] = honest[key];
    stepDay = touched.includes("firstDraftOn") ? addWorkdays(values.firstDraftOn, -teamDays(kinds).draft, isTeamDay) : honest.usualSendBy;
    if (stepDay !== null && stepDay >= today) sendBy = stepDay;
  } else {
    values.firstDraftOn = stored?.firstDraftOn ?? values.firstDraftOn;
    values.finalOn = stored?.finalOn ?? values.finalOn;
    if (state === "with_design") stepDay = values.finalOn;
  }
  return { state, values, sendBy, firstDraftOn: values.firstDraftOn, finalOn: values.finalOn, tooLate: state === "to_send" && stepDay !== null && stepDay < today, stepDay, late: stepDay !== null && stepDay < today };
}

const ICONS: Record<string, PlaceIcon[]> = { Slides: ["monitor"], Social: ["share"], "Not sure": ["monitor", "share"] };

/** Whether a place on the plan waits for this design: the ones named before 22.7, else by what the asker picked (before 22.14, where they said it is used). */
export function waitsForDesign(place: { placeId: string; icon: PlaceIcon }, brief: StoredBrief | undefined, answers: Answers): boolean {
  if (brief?.placeIds) return brief.placeIds.includes(place.placeId);
  const pieces = piecesOf(answers.lists.pieces);
  if (pieces.length > 0) return pieces.some((p) => (p.waits as PlaceIcon[] | undefined)?.includes(place.icon));
  return (answers.lists.used ?? ["Not sure"]).some((u) => ICONS[u]?.includes(place.icon));
}

/** What a place shows for its design work, while it is not ready. */
export type PlaceDesign = { state: DesignState; late: boolean };
/** What a list shows for a design job. */
export type DesignStep = PlaceDesign & { day: string | null; sentOn: string | null; facts: Facts | null };
