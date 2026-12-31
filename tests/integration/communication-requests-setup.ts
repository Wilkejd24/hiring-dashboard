// Shared setup for the communication request tests.

// Stories 22.3, 22.5 and 22.6: requests, their answers and what is made for them, through the data access layer. Every person and event is made up.

import { sql } from "drizzle-orm";
import { beforeEach } from "vitest";
import { type UserActor } from "@/data/access";
import { sendRequest } from "@/data/access/communications-asking";
import { listMyRequests } from "@/data/access/communications-requests";
import { getAddForm } from "@/data/access/communications";
import { sayYes, type YesInput } from "@/data/access/communications-answers";
import type { RequestInput } from "@/data/communications/model";
import { blankAnswers, type Answers } from "@/data/communications/request";
import { actorFor, addUser, giveCommunicationsTo, type OpenTo, ownerDb, resetDatabase, setCommunicationsManager } from "./helpers";

/** A Thursday in church time. */
export const NOW = new Date("2026-12-24T18:00:00Z");

export let PLACES: string[];

export let admin: UserActor, lead: UserActor, sam: UserActor, riley: UserActor;

export async function open(to: OpenTo = "everyone") {
  await giveCommunicationsTo(to);
}

export const TELL: Answers = { ...blankAnswers(), needs: ["tell"], time: "5:00 PM", place: "Parking lot", text: { why: "Free candy", action: "Bring a friend" } };

export const ALL: Answers = {
  ...TELL,
  needs: ["tell", "design", "signup"],
  text: { ...TELL.text, about: "Neighbors, feel welcome", askThem: "Name" },
  lists: { pieces: ["slides", "flyer"], look: ["Warm"] },
};

export const ask = (over: Partial<RequestInput> = {}): RequestInput => ({ what: "Trunk or Treat", audience: "Families", when: "date", date: "2027-03-14", note: "Bring candy", answers: TELL, askedBy: "", ...over });

export const sent = async (actor = sam, over: Partial<RequestInput> = {}) => {
  const result = await sendRequest(actor, ask(over), NOW);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.data.id;
};

export const own = async (id: string, actor = sam) => (await listMyRequests(actor)).find((r) => r.id === id)!;

export const yes = (over: Partial<YesInput> = {}): YesInput => ({ level: 4, placeIds: PLACES, when: "event", date: "", weeks: "", jobs: [], line: "", ...over });

export const put = async (id: string, over: Partial<YesInput> = {}, actor = sam) => {
  const result = await sayYes(lead, id, (await own(id, actor)).stamp, yes(over), NOW);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return (await own(id, actor)).itemId!;
};

export const rows = async () => (await ownerDb().execute(sql`SELECT * FROM communication_request ORDER BY id`)).rows;

export const count = async (table: "communication_item" | "communication_request") => Number((await ownerDb().execute(sql.raw(`SELECT count(*) AS n FROM ${table}`))).rows[0]!.n);

export const failed = (code: string, message?: string) => ({ ok: false, error: { code, ...(message ? { message } : {}) } });

export function setUpFile() {
  beforeEach(async () => {
    await resetDatabase();
    admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
    riley = actorFor(await addUser({ email: "riley@example.org", name: "Riley Fox", appRole: "interviewer" }));
    const avery = await addUser({ email: "avery@example.org", name: "Avery Stone", appRole: "staff" });
    await setCommunicationsManager(avery.id, true);
    lead = actorFor({ ...avery, communicationsAccess: true });
    await open();
    // Two places level 4 uses, and one it does not.
    const { places } = await getAddForm(lead, NOW);
    PLACES = places.filter((p) => ["Friday email, coming up", "Lobby slides"].includes(p.name)).map((p) => p.id);
  });
}
