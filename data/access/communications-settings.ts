import { eq } from "drizzle-orm";
import * as z from "zod";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { getDb, type Tx } from "@/data/platform/db";
import { DESIGN_URL_MAX, LEVELS, PLACE_NAME_MAX, WEEKS_MAX, type PlaceRule } from "@/data/communications/model";
import { cleanDeadlines, type Deadlines } from "@/data/communications/deadlines";
import { listPlaces, readChurchDeadlines, readDesignUrl, saveSettingTx } from "@/data/communications/plan";
import { communicationLevel, communicationPlace } from "@/data/communications/schema";
import { assertAccess, isAccessRefused, withAccess, type Actor } from "./index";

/**
 * Settings → Communications (story 22.1): the places and the weeks per level. All need
 * `communications.manage`. Events hold ids, enum values
 * and numbers only.
 */

const PERMISSION = "communications.manage" as const;

/** Each settings page reads only what it shows (story 19.7). A refusal is recorded; the read itself is not. */
export async function assertCommunicationsSetup(actor: Actor | null): Promise<void> {
  await assertAccess(actor, { permission: PERMISSION, action: "communication_setup.viewed", record: { type: "communication_setup" } });
}

export async function getCommunicationPlaces(actor: Actor | null): Promise<PlaceRule[]> {
  await assertCommunicationsSetup(actor);
  return listPlaces(getDb());
}

export async function getDesignSite(actor: Actor | null): Promise<string> {
  await assertCommunicationsSetup(actor);
  return readDesignUrl(getDb());
}

class Invalid extends Error {
  constructor(readonly fields: Record<string, string>) {
    super("Check the highlighted fields.");
  }
}

async function change(actor: Actor | null, action: string, details: Record<string, unknown>, run: (tx: Tx, userId: string) => Promise<void>): Promise<ActionResult<{ saved: true }>> {
  try {
    return ok(
      await withAccess<{ saved: true }>(actor, { permission: PERMISSION, action, record: { type: "communication_setup" }, details }, async (tx, a) => {
        await run(tx, a.userId);
        return { saved: true };
      }),
    );
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof Invalid) return fail("invalid_input", error.message, error.fields);
    throw error;
  }
}

/** An https address, or empty to hide the button. The address itself is not put in the log. */
export async function setDesignUrl(actor: Actor | null, value: unknown) {
  const url = typeof value === "string" ? value.trim() : "";
  return change(actor, "communication_setup.design_site_set", { set: url !== "" }, async (tx, userId) => {
    const valid = url === "" || (url.length <= DESIGN_URL_MAX && z.url({ protocol: /^https$/, hostname: z.regexes.domain }).safeParse(url).success);
    if (!valid) throw new Invalid({ designUrl: "Enter the whole address, starting with https://, or leave it empty." });
    await saveSettingTx(tx, { designUrl: url }, userId);
  });
}

export async function getDeadlines(actor: Actor | null): Promise<Deadlines> {
  await assertCommunicationsSetup(actor);
  return readChurchDeadlines(getDb());
}

/** How early staff ask (story 22.12). Requests already sent keep the ones they were sent under. */
export async function saveDeadlines(actor: Actor | null, input: unknown) {
  return change(actor, "communication_setup.deadlines_saved", {}, async (tx, userId) => {
    const deadlines = cleanDeadlines(input);
    if (!deadlines) throw new Invalid({ deadlines: "Choose a time for each one." });
    await saveSettingTx(tx, { deadlines }, userId);
  });
}

export type PlaceSettings = { name: string; weekday: number | null; spots: string; inUse: boolean; weeks: string[] };

/** A place's name, day, spots, whether it is used, and its weeks for levels 1 to 5 (blank: not suggested). */
export async function savePlaceSettings(actor: Actor | null, placeId: string, input: PlaceSettings) {
  return change(actor, "communication_setup.place_saved", { placeId: z.uuid().safeParse(placeId).success ? placeId : null }, async (tx) => {
    const problems: Record<string, string> = {};
    const name = typeof input?.name === "string" ? input.name.trim() : "";
    if (!name || name.length > PLACE_NAME_MAX) problems.name = `Give it a name of up to ${PLACE_NAME_MAX} characters.`;
    const weekday = input?.weekday ?? null;
    if (weekday !== null && !(Number.isInteger(weekday) && weekday >= 0 && weekday <= 6)) problems.weekday = "Choose a day.";
    const spotsText = String(input?.spots ?? "").trim();
    const spots = spotsText === "" ? null : Number(spotsText);
    if (spots !== null && !(Number.isInteger(spots) && spots >= 1 && spots <= 99)) problems.spots = "Enter 1 to 99, or leave it blank for no limit.";
    const weeks = LEVELS.map((level, i) => {
      const value = String(input?.weeks?.[i] ?? "").trim();
      return { level, weeks: value === "" || value === "0" ? null : Number(value) };
    });
    if (weeks.some((w) => w.weeks !== null && !(Number.isInteger(w.weeks) && w.weeks >= 1 && w.weeks <= WEEKS_MAX))) problems.weeks = `Enter 1 to ${WEEKS_MAX} weeks, or leave it blank.`;
    const places = await listPlaces(tx);
    if (!places.some((p) => p.id === placeId)) problems.name = "This place isn't there any more. Reload the page.";
    if (Object.keys(problems).length > 0) throw new Invalid(problems);
    await tx.update(communicationPlace).set({ name, weekday, spots, inUse: input.inUse === true }).where(eq(communicationPlace.id, placeId));
    await tx.delete(communicationLevel).where(eq(communicationLevel.placeId, placeId));
    const rows = weeks.flatMap((w) => (w.weeks === null ? [] : [{ placeId, level: w.level, weeks: w.weeks }]));
    if (rows.length > 0) await tx.insert(communicationLevel).values(rows);
  });
}

export async function moveCommunicationsPlace(actor: Actor | null, placeId: string, direction: "up" | "down") {
  return change(actor, "communication_setup.place_moved", { placeId: z.uuid().safeParse(placeId).success ? placeId : null, direction: direction === "up" ? "up" : "down" }, async (tx) => {
    const places = await listPlaces(tx);
    const at = places.findIndex((p) => p.id === placeId);
    const to = at + (direction === "up" ? -1 : 1);
    if (at < 0 || to < 0 || to >= places.length) return;
    const order = places.map((p) => p.id);
    [order[at], order[to]] = [order[to], order[at]];
    for (const [i, id] of order.entries()) await tx.update(communicationPlace).set({ position: i + 1 }).where(eq(communicationPlace.id, id));
  });
}
