import { eq } from "drizzle-orm";
import { recordAuditEventSafely } from "@/data/core/audit";
import { CHURCH_TIME_ZONE, churchDate } from "@/data/core/church-date";
import { errorFields } from "@/data/core/log";
import { user } from "@/data/core/schema";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { can } from "@/data/identity/permissions";
import { getDb } from "@/data/platform/db";
import { PlanningCenterError, readCalendar, type PlanningCenterKey } from "@/data/platform/planning-center";
import { isKeyUsable, open, seal } from "@/data/platform/secret-box";
import { addDays, isDay, weekStart } from "@/data/communications/days";
import { ASK_DAYS, claimCheck, COPY_DAYS, eventsOf, keepEventsTx, listEvents, listHappenings, readConnection, type FoundEvent, type Happening } from "@/data/communications/planning-center";
import { planningCenterConnection, planningCenterEvent } from "@/data/communications/planning-center-schema";
import { assertOpen, getPlan, Refusal, type Plan } from "./communications";
import { runAfterResponse } from "@/data/http/after-response";
import { assertAccess, isAccessRefused, withAccess, type Actor } from "./index";

/**
 * The calendar (story 22.9): what is happening beside what goes out for it, and the events in Planning Center that
 * still have no plan. Reading needs `communications.view`; which events have no plan, what was left out and connecting
 * need `communications.manage`. Planning Center is only read. The key is sealed, and never leaves again.
 */

const VIEW = "communications.view" as const;
const MANAGE = "communications.manage" as const;
const CONNECT = "communications.connect" as const;

const clock = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
/** "December 24 at 3:10 PM". */
const readWords = (at: Date) => clock.format(at).replace(/\s/g, " ").replace(/, (?=\d+:)/, " at ");

/** The request form, filled in from an event. */
const planItHref = (id: string) => `/communications/requests/new?event=${encodeURIComponent(id)}`;

export type EventLine = { id: string; name: string; day: string };

export type CalendarView = {
  plan: Plan;
  happening: Happening[];
  /** Places with room left, as `placeId:monday`, from this week on. */
  open: string[];
  /** For whoever plans; null for everyone else. */
  events: {
    connection: "none" | "refused" | "on";
    /** Whether this person may connect it. */
    mayConnect: boolean;
    /** When the events were last read, in church time. Null: not connected. */
    readAt: string | null;
    unplanned: EventLine[];
    /** Weekly things, room use and time off, and what someone said needs no plan. */
    skipped: EventLine[];
    routine: EventLine[];
  } | null;
};

export async function getCalendar(actor: Actor | null, from: string | undefined, weeks: number, now: Date = new Date()): Promise<CalendarView> {
  // Story 19.12: the second read runs beside the first, on one more connection. The first starts it once its own
  // access check has passed, so a refusal is still one line; and it writes its line only after the first has succeeded.
  let beside: Promise<Told> | undefined;
  const planned: Promise<Plan> = getPlan(actor, from, weeks, now, () => {
    beside = readTold(actor, from, weeks, now, planned);
    beside.catch(() => {});
  });
  let plan: Plan;
  let told: Told;
  try {
    plan = await planned;
    runAfterResponse(() => refreshEvents());
    told = await beside!;
  } catch (error) {
    // Neither is left running after the page has answered.
    await beside?.catch(() => {});
    throw error;
  }
  const { manage, happening, events } = told;
  const open = plan.places
    .filter((p) => p.inUse && p.spots !== null)
    .flatMap((p) =>
      plan.weeks
        .filter((monday) => monday >= weekStart(plan.today))
        .filter((monday) => new Set(plan.rows.filter((r) => r.placeId === p.id && weekStart(r.day) === monday).map((r) => r.itemId)).size < p.spots!)
        .map((monday) => `${p.id}:${monday}`),
    );
  return { plan, happening, open: manage ? open : [], events };
}

/** What the calendar holds besides the plan: what is happening, and Planning Center's events. */
type Told = Pick<CalendarView, "happening" | "events"> & { manage: boolean };

function readTold(actor: Actor | null, from: string | undefined, weeks: number, now: Date, planned: Promise<unknown>): Promise<Told> {
  return withAccess<Told>(
    actor,
    { permission: VIEW, action: "communication_calendar.viewed", record: { type: "communication_plan" }, details: (r) => ({ count: r.happening.length }) },
    async (tx, a) => {
      assertOpen(a);
      const manage = can(a, MANAGE);
      // The same weeks the plan shows.
      const today = churchDate(now);
      const start = weekStart(isDay(from) ? from : today);
      const end = addDays(start, 7 * weeks - 1);
      const line = (e: { id: string; name: string; onDate: string }): EventLine => ({ id: e.id, name: e.name, day: e.onDate });
      const known = await listHappenings(tx, start, end, manage ? null : a.userId);
      const keys = new Set(known.flatMap((h) => [h.key, `${h.title.toLowerCase()}|${h.day}`]));
      // An event already told by what was asked for it is not told twice.
      const near = (await listEvents(tx, start, end)).filter((e) => e.listed && !keys.has(e.requestId ?? "") && !keys.has(e.itemId ?? "") && !keys.has(`${e.name.toLowerCase()}|${e.onDate}`));
      const happening = [
        ...known,
        ...near.map((e): Happening => {
          const ahead = e.onDate >= today && !e.planned;
          return { key: e.id, href: ahead ? planItHref(e.id) : null, title: e.name, day: e.onDate, state: manage && ahead && !e.skippedAt ? "unplanned" : "on" };
        }),
      ].sort((x, y) => x.day.localeCompare(y.day) || x.title.localeCompare(y.title));

      if (!manage) {
        await planned;
        return { manage, happening, events: null };
      }

      const connection = await readConnection(tx);
      const ahead = connection ? (await listEvents(tx, today, addDays(today, ASK_DAYS))).filter((e) => !e.planned) : [];
      await planned;
      return {
        manage,
        happening,
        events: {
          mayConnect: can(a, CONNECT),
          readAt: connection ? readWords(connection.readAt) : null,
          connection: !connection ? "none" : connection.refused ? "refused" : "on",
          unplanned: ahead.filter((e) => e.listed && !e.skippedAt).map(line),
          skipped: ahead.filter((e) => e.skippedAt).map(line),
          routine: ahead.filter((e) => !e.listed && !e.skippedAt).map(line),
        },
      };
    },
  );
}

/** "Doesn't need it", and putting it back. */
export async function skipEvent(actor: Actor | null, id: unknown, skip: boolean): Promise<ActionResult<{ id: string }>> {
  try {
    return ok(
      await withAccess<{ id: string }>(actor, { permission: MANAGE, action: skip ? "planning_center_event.skipped" : "planning_center_event.put_back", record: { type: "planning_center_event" } }, async (tx, a) => {
        assertOpen(a);
        const [row] = typeof id === "string" ? await tx.update(planningCenterEvent).set({ skippedAt: skip ? new Date() : null }).where(eq(planningCenterEvent.id, id)).returning({ id: planningCenterEvent.id }) : [];
        if (!row) throw new Refusal("not_found", "This event isn’t in Planning Center any more. Reload the page.");
        return row;
      }),
    );
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof Refusal) return fail(error.code, error.message, error.fields);
    throw error;
  }
}

// ---------------------------------------------------------------------------
// The connection

const AAD = "planning_center_connection:1";
const KEY_PART_MAX = 200;
/** The copy is good for this long; the calendar shows it at once and it is brought up to date after the page is sent. */
const FRESH_MS = 30 * 60 * 1000;

/** All that is on the calendar from today on, what has already begun today included. Throws PlanningCenterError. */
async function ask(key: PlanningCenterKey, now: Date): Promise<FoundEvent[]> {
  const events = eventsOf(await readCalendar(key, new Date(now.getTime() - 86_400_000), new Date(now.getTime() + COPY_DAYS * 86_400_000)), churchDate(now));
  if (!events) throw new PlanningCenterError("unavailable");
  return events;
}

/** Brings the copy of the events up to date when it is older than half an hour. Shows nothing and answers nobody, so it checks no one. Never throws. */
export async function refreshEvents(now: Date = new Date()): Promise<void> {
  try {
    const connection = await claimCheck(getDb(), new Date(now.getTime() - FRESH_MS), now);
    if (!connection) return;
    const opened = await open(connection.sealed, process.env.GOOGLE_TOKEN_KEY, AAD);
    try {
      if (opened === null) throw new PlanningCenterError("refused");
      const events = await ask(JSON.parse(opened) as PlanningCenterKey, now);
      await getDb().transaction(async (tx) => {
        // Not over a key that was changed or removed while we asked.
        const [same] = await tx.update(planningCenterConnection).set({ readAt: now }).where(eq(planningCenterConnection.connectedAt, connection.connectedAt)).returning({ id: planningCenterConnection.id });
        if (same) await keepEventsTx(tx, events, churchDate(now));
      });
    } catch (error) {
      if (!(error instanceof PlanningCenterError)) throw error;
      const { kind } = error;
      console.error("planning_center.refresh_failed", { kind });
      if (kind === "refused") {
        await getDb().update(planningCenterConnection).set({ refused: true }).where(eq(planningCenterConnection.connectedAt, connection.connectedAt));
        await recordRefused(null, "stopped_working");
      }
    }
  } catch (error) {
    console.error("planning_center.refresh_failed", errorFields(error));
  }
}

/** The key was not accepted. The key itself is never recorded. */
const recordRefused = (actorUserId: string | null, rule: "not_accepted" | "stopped_working") => recordAuditEventSafely(getDb(), { actorUserId, action: "planning_center.key_refused", outcome: "refused", recordType: "communication_setup", details: { rule } });

/** The key is for admins alone: it reaches as far as the account it came from. */
const assertConnect = (actor: Actor | null) => assertAccess(actor, { permission: CONNECT, action: "planning_center.viewed", record: { type: "communication_setup" } });

export type PlanningCenterSetup = { ready: boolean; connection: { by: string; at: string; readAt: string; refused: boolean } | null };

export async function getPlanningCenterSetup(actor: Actor | null): Promise<PlanningCenterSetup> {
  await assertConnect(actor);
  const [row] = await getDb().select({ by: user.name, at: planningCenterConnection.connectedAt, readAt: planningCenterConnection.readAt, refused: planningCenterConnection.refused }).from(planningCenterConnection).innerJoin(user, eq(user.id, planningCenterConnection.connectedBy));
  return { ready: isKeyUsable(), connection: row ? { ...row, at: churchDate(row.at), readAt: readWords(row.readAt) } : null };
}

/** Checks the key by reading the calendar with it, then keeps it sealed with the events it gave. */
export async function connectPlanningCenter(actor: Actor | null, input: { id: unknown; secret: unknown }, now: Date = new Date()): Promise<ActionResult<{ events: number; replaced: boolean }>> {
  try {
    const allowed = await assertConnect(actor);
    const part = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const key = { id: part(input?.id), secret: part(input?.secret) };
    const fields: Record<string, string> = {};
    if (!key.id || key.id.length > KEY_PART_MAX) fields.id = "Paste the Client ID.";
    if (!key.secret || key.secret.length > KEY_PART_MAX) fields.secret = "Paste the Secret.";
    if (Object.keys(fields).length > 0) return fail("invalid_input", "Check the highlighted fields.", fields);
    if (!isKeyUsable()) return fail("not_ready", "The portal can’t keep this safely yet. Ask whoever looks after it.");
    let events: FoundEvent[];
    try {
      events = await ask(key, now);
    } catch (error) {
      if (!(error instanceof PlanningCenterError)) throw error;
      if (error.kind === "refused") await recordRefused(allowed.userId, "not_accepted");
      return error.kind === "refused"
        ? fail("invalid_input", "Planning Center didn’t accept these. Copy both again, and check that the account can see the calendar.")
        : fail("unavailable", "Planning Center didn’t answer. Try again in a minute.");
    }
    const sealed = await seal(JSON.stringify(key), process.env.GOOGLE_TOKEN_KEY, AAD);
    return ok(
      await withAccess<{ events: number; replaced: boolean }>(actor, { permission: CONNECT, action: "planning_center.connected", record: { type: "communication_setup" }, details: (r) => ({ count: r.events, replaced: r.replaced }) }, async (tx, a) => {
        const values = { sealed, connectedBy: a.userId, connectedAt: now, checkedAt: now, readAt: now, refused: false };
        const replaced = (await readConnection(tx)) !== null;
        await tx.insert(planningCenterConnection).values(values).onConflictDoUpdate({ target: planningCenterConnection.id, set: values });
        await keepEventsTx(tx, events, churchDate(now));
        return { events: events.length, replaced };
      }),
    );
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    throw error;
  }
}

/** Forgets the key and the events copied with it. Requests made from them stay. */
export async function disconnectPlanningCenter(actor: Actor | null): Promise<ActionResult<{ done: true }>> {
  try {
    return ok(
      await withAccess<{ done: true }>(actor, { permission: CONNECT, action: "planning_center.disconnected", record: { type: "communication_setup" } }, async (tx) => {
        await tx.delete(planningCenterConnection);
        await tx.delete(planningCenterEvent);
        return { done: true };
      }),
    );
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    throw error;
  }
}
