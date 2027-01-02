import { chosenPlaces } from "@/data/communications/dates";
import { TIME_MAX, type Level } from "@/data/communications/model";
import { listPlaces } from "@/data/communications/plan";
import type { Answers } from "@/data/communications/request";
import type { RequestRow } from "@/data/communications/request-queries";
import type { Tx } from "@/data/platform/db";
import { cleanItem, invalid, putOnPlanTx, Refusal } from "./communications";
import type { UserActor } from "./index";

/** A request that asks for people to be told goes on the plan: how big it is and where it goes (story 22.6). */

export type PlanInput = {
  /** How big it is and where it goes. */
  level: number;
  placeIds: string[];
  /** When the request has no date: the event's, or the first day and a number of weeks. */
  when: "event" | "ongoing";
  date: string;
  weeks: string;
};

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** The new item's id. Anything wrong is added to `problems`, and then nothing is saved. */
export async function planRequestTx(tx: Tx, a: UserActor, row: RequestRow, answers: Answers, input: PlanInput, today: string, problems: Record<string, string>): Promise<string> {
  const places = await listPlaces(tx);
  const ids = Array.isArray(input?.placeIds) ? places.filter((p) => p.inUse && input.placeIds.includes(p.id)).map((p) => p.id) : [];
  if (ids.length === 0) problems.places = "Choose at least one place.";
  const ongoing = row.onDate === null && input?.when === "ongoing";
  const day = row.onDate ?? text(input?.date);
  const clean = await cleanItem(
    tx,
    // A request asks for the time in more words than the plan has room for.
    { title: row.what, level: input?.level, when: ongoing ? "ongoing" : "event", eventDate: day, eventTime: answers.time.slice(0, TIME_MAX), startDate: day, weeks: text(input?.weeks), ownerId: a.userId, audience: row.audience, notes: "" },
    today,
    null,
  ).catch((error: unknown) => {
    if (error instanceof Refusal && error.fields) return void Object.assign(problems, error.fields);
    throw error;
  });
  if (Object.keys(problems).length > 0 || !clean) throw invalid(problems);
  return putOnPlanTx(tx, a, clean, today, chosenPlaces(places, clean.level as Level, ids));
}
