import { addDays, longDay, weekdayOf } from "./days";
import type { PlaceIcon } from "./model";
import type { Answers } from "./request";

/**
 * Stories 22.2 and 22.7: design work, its dates and its brief. Pure, shared by the server and the browser. The brief's
 * questions are the design team's own, in their order. Nothing here names them or their website.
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

export const BRIEF_TEXT_MAX = 4000;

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
const TEAM_DAYS: Record<string, number> = { event: 5, series: 10, shirts: 5, booklet: 20, big: 25 };
export const teamDays = (size: string | undefined) => {
  const all = TEAM_DAYS[size ?? "event"] ?? 5;
  const changes = Math.round(all * 0.4);
  return { draft: all - changes, changes };
};

export type DesignDates = { sendBy: string; firstDraftOn: string; finalOn: string };

/** Working back from the day the final is due; when that is too late, or no day is set, the earliest honest dates from today. */
export function designDates(finalOn: string | null, today: string, size?: string): DesignDates & { tooLate: boolean; usualSendBy: string | null } {
  const { draft, changes } = teamDays(size);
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

/** When the next draft and the final are due once changes are asked for. */
export function afterChanges(finalOn: string, today: string, size?: string): { firstDraftOn: string; finalOn: string } {
  const firstDraftOn = addWorkdays(today, teamDays(size).changes, isTeamDay);
  return { firstDraftOn, finalOn: finalOn < firstDraftOn ? firstDraftOn : finalOn };
}

/** What a request says, as far as a brief needs it. */
export type BriefFrom = { what: string; audience: string; onDate: string | null; answers: Answers };

const SIZE_OF: Record<string, (typeof SIZES)[number]> = { Slides: "1920x1080", Social: "1080x1080 square" };

/** The brief in the asker's own words. What only a person knows stays open, and a printed size is never guessed. */
export function fillBrief({ what, audience, onDate, answers }: BriefFrom, dates: DesignDates): BriefValues {
  const { text, lists } = answers;
  const used = lists.used ?? [];
  const printed = used.includes("Something printed");
  const when = onDate ? [longDay(onDate), answers.time].filter(Boolean).join(", ") : "";
  const sizes = used.map((u) => SIZE_OF[u]);
  return {
    title: what,
    finalized: null,
    content: text.words || [what, when, answers.place].filter(Boolean).join("\n"),
    firstDraftOn: dates.firstDraftOn,
    finalOn: dates.finalOn,
    sizes: SIZES.filter((s) => sizes.includes(s)),
    bleeds: printed,
    audience,
    inspiration: text.links ?? "",
    description: [
      text.made,
      text.seen && `Who will see it, and what it should do: ${text.seen}`,
      lists.look && `The look: ${lists.look.join(", ")}`,
      text.dims && `Size: ${text.dims}`,
      text.designWhy && `Why that day: ${text.designWhy}`,
    ]
      .filter(Boolean)
      .join("\n"),
    fileTypes: FILE_TYPES.filter((t) => (t === ".pdf" ? printed : t === ".jpg" ? used.some((u) => u !== "Something printed") || used.length === 0 : false)),
    stockPhotos: null,
  };
}

/** `placeIds`: only on work from before 22.7, which named its places. `touched`: what a person changed. */
export type StoredBrief = { placeIds?: string[]; values?: BriefValues; touched?: string[] };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The fields a save changed, added to those changed before. */
export const touchedBy = (before: BriefValues, after: BriefValues, touched: readonly string[]): string[] => [
  ...new Set([...touched, ...(Object.keys(after) as (keyof BriefValues)[]).filter((k) => !same(before[k], after[k]))]),
];

export type Facts = "right" | "wrong";
export type DesignStored = { state: DesignState; sentOn: string | null; firstDraftOn: string | null; finalOn: string | null; brief: StoredBrief; draftLink: string; facts: Facts | null; factsNote: string };

export type DesignNow = DesignDates & {
  state: DesignState;
  values: BriefValues;
  /** Too late for the usual dates; these are the earliest honest ones. */
  tooLate: boolean;
  /** The day the next step is due: send, draft or approve. Null once approved, or when nothing says. */
  stepDay: string | null;
  late: boolean;
};

/** Where one design job is today, from what is stored (nothing, until someone touches it) and what the request says. */
export function designNow(stored: DesignStored | null, job: { dueOn: string | null; doneOn: string | null }, from: BriefFrom, today: string): DesignNow {
  const size = from.answers.text.size;
  const honest = designDates(job.dueOn, today, size);
  const state: DesignState = stored?.state ?? (job.doneOn ? "approved" : "to_send");
  const values: BriefValues = { ...(stored?.brief.values ?? fillBrief(from, honest)) };
  const touched = stored?.brief.touched ?? [];
  let sendBy = honest.sendBy, stepDay: string | null = null;
  if (state === "to_send") {
    // Dates nobody typed follow the day, so none is ever in the past.
    for (const key of ["firstDraftOn", "finalOn"] as const) if (!touched.includes(key)) values[key] = honest[key];
    stepDay = touched.includes("firstDraftOn") ? addWorkdays(values.firstDraftOn, -teamDays(size).draft, isTeamDay) : honest.usualSendBy;
    if (stepDay !== null && stepDay >= today) sendBy = stepDay;
  } else {
    values.firstDraftOn = stored?.firstDraftOn ?? values.firstDraftOn;
    values.finalOn = stored?.finalOn ?? values.finalOn;
    if (state === "with_design") stepDay = values.firstDraftOn;
    else if (state === "draft_back") stepDay = values.finalOn;
  }
  return { state, values, sendBy, firstDraftOn: values.firstDraftOn, finalOn: values.finalOn, tooLate: state === "to_send" && stepDay !== null && stepDay < today, stepDay, late: stepDay !== null && stepDay < today };
}

const ICONS: Record<string, PlaceIcon[]> = { Slides: ["monitor"], Social: ["share"], "Not sure": ["monitor", "share"] };

/** Whether a place on the plan waits for this design: the ones named before 22.7, else by where the asker said it is used. */
export function waitsForDesign(place: { placeId: string; icon: PlaceIcon }, brief: StoredBrief | undefined, answers: Answers): boolean {
  if (brief?.placeIds) return brief.placeIds.includes(place.placeId);
  return (answers.lists.used ?? ["Not sure"]).some((u) => ICONS[u]?.includes(place.icon));
}

/** What a place shows for its design work, while it is not ready. */
export type PlaceDesign = { state: DesignState; late: boolean };
/** What a list shows for a design job. */
export type DesignStep = PlaceDesign & { day: string | null; facts: Facts | null };
