// Shared setup for the Planning Center calendar tests.

// Story 22.9: the calendar and the events copied from Planning Center, which is never called here. Every person and event is made up.

import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { type UserActor } from "@/data/access";
import { sendRequest } from "@/data/access/communications-requests";
import { connectPlanningCenter, getCalendar } from "@/data/access/communications-calendar";
import { blankAnswers } from "@/data/communications/request";
import { setPlanningCenterForTests } from "@/data/platform/planning-center";
import { actorFor, addUser, giveCommunicationsTo, ownerDb, resetDatabase, setCommunicationsManager } from "./helpers";

/** A Thursday in church time. */
export const NOW = new Date("2026-12-24T18:00:00Z");

export const later = (days: number, minutes = 0) => new Date(NOW.getTime() + days * 86_400_000 + minutes * 60_000);

export const KEY = { id: "made-up-id", secret: "made-up-secret" };

export type Made = { id: string; name: string; starts: string; told?: string; recurrence?: string; location?: string | null; shown?: boolean; allDay?: boolean };

export const page = (rows: Made[], next?: string) => ({
  data: rows.map((r, i) => ({
    type: "EventInstance",
    id: `${r.id}-${i}`,
    attributes: { name: r.name, starts_at: r.starts, published_starts_at: r.told ?? null, all_day_event: r.allDay ?? false, recurrence: r.recurrence ?? "None", location: r.location ?? null },
    relationships: { event: { data: { type: "Event", id: r.id } } },
  })),
  included: rows.map((r) => ({ type: "Event", id: r.id, attributes: { name: r.name, visible_in_church_center: r.shown ?? true } })),
  links: next ? { next } : {},
});

export const PARENTS: Made = { id: "1", name: "Parent night", starts: "2027-01-23T00:00:00Z", told: "2027-01-23T00:30:00Z", location: "Room 12 - 1 Elm Street, Springfield" };

export const COURSE: Made[] = ["2027-01-13", "2027-01-20", "2027-01-27"].map((d) => ({ id: "2", name: "Cooking course", starts: `${d}T18:00:00Z`, recurrence: "CustomDates" }));

export const CHOIR: Made = { id: "3", name: "Choir practice", starts: "2026-12-30T00:00:00Z", recurrence: "Weekly" };

export const AWAY: Made = { id: "4", name: "Riley is away", starts: "2026-12-29T06:00:00Z", allDay: true, shown: false };

export let admin: UserActor, lead: UserActor, sam: UserActor;

export let answer: () => unknown;

export const setAnswer = (next: () => unknown) => {
  answer = next;
};

export const calls: string[] = [];

export const connect = async () => expect(await connectPlanningCenter(admin, KEY, NOW)).toMatchObject({ ok: true, data: { events: 4 } });

export const calendar = (actor: UserActor, now = NOW, from?: string) => getCalendar(actor, from, 6, now);

export const names = (rows: { name: string }[]) => rows.map((r) => r.name);

export const rows = async (table: string) => (await ownerDb().execute(sql.raw(`SELECT * FROM ${table}`))).rows;

export const planIt = async (actor = sam) => {
  const sent = await sendRequest(actor, { what: "An evening for parents", audience: "Parents", when: "date", date: "2027-01-22", note: "", answers: { ...blankAnswers(), needs: ["tell"], text: { why: "Rest", action: "Come" } }, askedBy: "", eventId: "1" }, NOW);
  if (!sent.ok) throw new Error(JSON.stringify(sent.error));
  return sent.data.id;
};

export function setUpFile() {
  beforeEach(async () => {
    vi.stubEnv("GOOGLE_TOKEN_KEY", Buffer.alloc(32, 7).toString("base64"));
    await resetDatabase();
    admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
    const avery = await addUser({ email: "avery@example.org", name: "Avery Stone", appRole: "staff" });
    await setCommunicationsManager(avery.id, true);
    lead = actorFor({ ...avery, communicationsAccess: true });
    await giveCommunicationsTo("everyone");
    calls.length = 0;
    answer = () => page([PARENTS, ...COURSE, CHOIR, AWAY]);
    setPlanningCenterForTests(async (path) => {
      calls.push(path);
      return answer();
    });
  });

  afterEach(() => {
    setPlanningCenterForTests(null);
    vi.unstubAllEnvs();
  });
}
