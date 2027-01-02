// Shared setup for the design job tests.

// Stories 22.2 and 22.7: the design job of a request, its brief, sending it, the facts check and done, through the data access layer. Every person and event is made up.

import { sql } from "drizzle-orm";
import { beforeEach } from "vitest";
import { type UserActor } from "@/data/access";
import { getRequest, sayYes, setJobDone } from "@/data/access/communications-answers";
import { sendRequest } from "@/data/access/communications-requests";
import { getAddForm } from "@/data/access/communications";
import { askForFacts, checkFacts, markSent } from "@/data/access/communications-design";
import { blankAnswers } from "@/data/communications/request";
import { actorFor, addUser, giveCommunicationsTo, ownerDb, resetDatabase, setCommunicationsManager } from "./helpers";

/** A Thursday in church time. */
export const NOW = new Date("2026-12-24T18:00:00Z");

export const day = (d: string) => new Date(`${d}T18:00:00Z`);

export const DRAFT = "https://files.example.org/draft-1";

/** `sam` asks, `maker` has the design job, `lead` answers, `other` has nothing to do with it. */
export let admin: UserActor, lead: UserActor, sam: UserActor, maker: UserActor, other: UserActor;

/** Sam's request with a design, answered yes. */
export async function asked(from: UserActor = sam) {
  const answers = { ...blankAnswers(), needs: ["tell", "design"] as ("tell" | "design")[], time: "5:00 PM", place: "Fellowship hall", text: { why: "Free soup", action: "Come", about: "Secret neighbors", wordsFinal: "Yes", photos: "No" }, lists: { pieces: ["slides"] } };
  const sent = await sendRequest(from, { what: "Soup Supper", audience: "Families", when: "date", date: "2027-02-21", note: "", answers, askedBy: "" }, NOW);
  if (!sent.ok) throw new Error(JSON.stringify(sent.error));
  const id = sent.data.id;
  const { places } = await getAddForm(lead, NOW);
  const placeIds = places.filter((p) => ["Lobby slides", "Social"].includes(p.name)).map((p) => p.id);
  const stamp = (await getRequest(lead, id, NOW))!.stamp;
  const yes = await sayYes(lead, id, stamp, { level: 4, placeIds, when: "event", date: "", weeks: "", jobs: [{ kind: "design", ownerId: maker.userId, dueOn: "2027-01-29" }], line: "" }, NOW);
  if (!yes.ok) throw new Error(JSON.stringify(yes.error));
  return id;
}

export const view = async (id: string, who = lead, now = NOW) => (await getRequest(who, id, now))!;

export const design = async (id: string, who = lead, now = NOW) => (await view(id, who, now)).design!;

export const send = async (id: string, who: UserActor, sent = true) => {
  const d = await design(id);
  return markSent(who, d.jobId, d.version, sent, NOW);
};

export const askFacts = async (id: string, who: UserActor, link = DRAFT) => {
  const d = await design(id);
  return askForFacts(who, d.jobId, d.version, link, NOW);
};

export const finish = async (id: string, who: UserActor, done = true, link = "") => setJobDone(who, (await design(id)).jobId, { done, link }, NOW);

export const check = async (id: string, right: boolean, note = "", who = sam) => {
  const d = await design(id);
  return checkFacts(who, d.jobId, d.version, { right, note }, NOW);
};

export const snapshot = async () =>
  (await ownerDb().execute(sql`SELECT (SELECT json_agg(d ORDER BY job_id) FROM communication_design_work d) AS design, (SELECT json_agg(j ORDER BY id) FROM communication_job j) AS jobs, (SELECT count(*) FROM communication_request) AS requests, (SELECT design_url FROM communication_settings) AS url`)).rows[0];

export const OK = { ok: true };

export const refused = (code: string) => ({ ok: false, error: { code } });

export function setUpFile() {
  beforeEach(async () => {
    await resetDatabase();
    admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
    maker = actorFor(await addUser({ email: "riley@example.org", name: "Riley Fox", appRole: "staff" }));
    other = actorFor(await addUser({ email: "taylor@example.org", name: "Taylor Moss", appRole: "staff" }));
    const avery = await addUser({ email: "avery@example.org", name: "Avery Stone", appRole: "staff" });
    await setCommunicationsManager(avery.id, true);
    lead = actorFor({ ...avery, communicationsAccess: true });
    await giveCommunicationsTo("everyone");
  });
}
