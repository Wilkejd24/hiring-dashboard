// Checks what was typed about something on the plan before it is saved.

import type { Tx } from "@/data/platform/db";
import { addDays, isDay } from "@/data/communications/days";
import { AUDIENCE_MAX, LEVELS, NOTES_MAX, TIME_MAX, TITLE_MAX, WEEKS_MAX, type AddInput, type ItemInput, type Level, type Timing } from "@/data/communications/model";
import { isPlanPerson, type ItemRow } from "@/data/communications/plan";
import { findEvent } from "@/data/communications/planning-center";
import { invalid, text } from "./communications-rules";
import { isId } from "@/data/core/ids";

/** When an item happens, as its saved columns say. */
export const timingOf = (item: Pick<ItemRow, "eventDate" | "ongoingStart" | "ongoingWeeks">): Timing =>
  item.eventDate ? { kind: "event", date: item.eventDate } : { kind: "ongoing", start: item.ongoingStart!, weeks: item.ongoingWeeks! };

export type Clean = {
  title: string;
  level: Level;
  eventDate: string | null;
  eventTime: string | null;
  ongoingStart: string | null;
  ongoingWeeks: number | null;
  ownerId: string;
  audience: string;
  notes: string;
};

/** `keep`: the day an item being edited already has, which may be past. */
export async function cleanItem(tx: Tx, input: ItemInput, today: string, keep: string | null): Promise<Clean> {
  const problems: Record<string, string> = {};
  const title = text(input?.title);
  if (!title || title.length > TITLE_MAX) problems.title = `Say what it is, in up to ${TITLE_MAX} characters.`;
  const level = LEVELS.find((l) => l === Number(input?.level));
  if (!level) problems.level = "Choose a level.";
  const ongoing = input?.when === "ongoing";
  const day = text(ongoing ? input?.startDate : input?.eventDate);
  if (!isDay(day) || day.slice(0, 4) < "2020" || day > addDays(today, 3 * 365)) problems[ongoing ? "startDate" : "eventDate"] = "Choose a date.";
  else if (day < today && day !== keep) problems[ongoing ? "startDate" : "eventDate"] = "Choose today or a later day.";
  const weeks = Number(text(input?.weeks));
  if (ongoing && !(Number.isInteger(weeks) && weeks >= 1 && weeks <= WEEKS_MAX)) problems.weeks = `Enter 1 to ${WEEKS_MAX} weeks.`;
  const eventTime = ongoing ? "" : text(input?.eventTime);
  if (eventTime.length > TIME_MAX) problems.eventTime = `Keep the time under ${TIME_MAX} characters.`;
  const audience = text(input?.audience);
  if (audience.length > AUDIENCE_MAX) problems.audience = `Keep this under ${AUDIENCE_MAX} characters.`;
  const notes = text(input?.notes);
  if (notes.length > NOTES_MAX) problems.notes = `Keep the notes under ${NOTES_MAX} characters.`;
  const ownerId = text(input?.ownerId);
  if (!isId(ownerId) || !(await isPlanPerson(tx, ownerId))) problems.ownerId = "Choose who has it.";
  if (Object.keys(problems).length > 0) throw invalid(problems);
  return {
    title,
    level: level!,
    eventDate: ongoing ? null : day,
    eventTime: eventTime || null,
    ongoingStart: ongoing ? day : null,
    ongoingWeeks: ongoing ? weeks : null,
    ownerId,
    audience,
    notes,
  };
}

type Direct = { title: string; audience: string; notes: string; planningCenterEventId: string | null; eventDate: string | null };

/** What is said about something added straight to the plan. `keep`: the event it already has, which may have left the calendar. */
export async function cleanDirect(tx: Tx, input: Pick<AddInput, "title" | "audience" | "notes" | "eventId">, keep: ItemRow | null): Promise<{ clean: Direct; problems: Record<string, string> }> {
  const problems: Record<string, string> = {};
  const title = text(input?.title), audience = text(input?.audience), notes = text(input?.notes), eventId = text(input?.eventId);
  if (!title || title.length > TITLE_MAX) problems.title = `Say what it is, in up to ${TITLE_MAX} characters.`;
  if (audience.length > AUDIENCE_MAX) problems.audience = `Keep this under ${AUDIENCE_MAX} characters.`;
  if (notes.length > NOTES_MAX) problems.notes = `Keep this under ${NOTES_MAX} characters.`;
  let eventDate: string | null = null;
  if (eventId) {
    const event = await findEvent(tx, eventId);
    if (event?.listed) eventDate = event.onDate;
    else if (keep && keep.planningCenterEventId === eventId) eventDate = keep.eventDate;
    else problems.eventId = "That event isn’t on the calendar any more. Choose another, or none.";
  }
  return { clean: { title, audience, notes, planningCenterEventId: eventId || null, eventDate }, problems };
}
