// The made-up people of the time off tests, and what they do. Every person, day and note is made up.
import type { UserActor } from "@/data/access";
import { renderToReadableStream } from "react-dom/server.edge";
import { eq } from "drizzle-orm";
import { answerTimeOff } from "@/data/access/time-off-answering";
import { askForTimeOff, type AskInput } from "@/data/access/time-off-asking";
import { getTimeOffHome } from "@/data/access/time-off-views";
import { saveTimeOffSetup } from "@/data/access/time-off-setup";
import { user } from "@/data/core/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { timeOff, timeOffSettings } from "@/data/time-off/schema";
import { actorFor, addUser, clearEmails, ownerDb, resetDatabase } from "./helpers";

/** A Tuesday, noon at the church. */
export const NOW = new Date("2027-07-06T17:00:00Z");
export const NOTE = "My sister Quillfeather is visiting";
export const WHY = "Three of us would be out, Quillfeather";

export let avery: UserActor, marlow: UserActor, robin: UserActor, indra: UserActor, otherAdmin: UserActor;
export let later: AfterResponseTask[] = [];
export const dropLater = () => void (later = []);

export const unwrap = <T>(r: { ok: true; data: T } | { ok: false; error: { message: string; fields?: Record<string, string> } }): T => {
  if (!r.ok) throw new Error(`${r.error.message} ${JSON.stringify(r.error.fields ?? {})}`);
  return r.data;
};
export const input = (first: string, last = first, more: Partial<AskInput> = {}): AskInput => ({ first, last, part: "all", note: "", ...more });
export const ask = async (who: UserActor, first: string, last = first, more: Partial<AskInput> = {}) => unwrap(await askForTimeOff(who, input(first, last, more), NOW));
export const yes = async (who: UserActor, r: { id: string; stamp: string }) => answerTimeOff(who, r.id, r.stamp, { yes: true });
export const no = async (who: UserActor, r: { id: string; stamp: string }, reason = WHY) => answerTimeOff(who, r.id, r.stamp, { yes: false, reason });
export const waitingFor = async (who: UserActor, now = NOW) => (await getTimeOffHome(who, now))?.toAnswer ?? [];
export const setActive = (who: UserActor, active: boolean) => ownerDb().update(user).set({ active }).where(eq(user.id, who.userId));
export const rowOf = async (id: string) => (await ownerDb().select().from(timeOff).where(eq(timeOff.id, id)))[0];
export const runLater = async () => {
  for (const task of later.splice(0)) await task();
};

/** A fresh database with the five made-up people, and nothing sent by itself. */
export async function makePeople() {
  await resetDatabase();
  await clearEmails();
  later = [];
  setAfterResponseForTests((task) => void later.push(task));
  avery = actorFor(await addUser({ email: "avery@example.org", name: "Avery Lane", appRole: "admin" }));
  marlow = actorFor(await addUser({ email: "marlow@example.org", name: "Marlow Finch", appRole: "staff" }));
  robin = actorFor(await addUser({ email: "robin@example.org", name: "Robin Hale", appRole: "staff" }));
  indra = actorFor(await addUser({ email: "indra@example.org", name: "Indra Moss", appRole: "staff" }));
  otherAdmin = actorFor(await addUser({ email: "other@example.org", name: "Otto Admin", appRole: "admin" }));
}
export const setUp = async () => unwrap(await saveTimeOffSetup(otherAdmin, { approverId: avery.userId }));
/** As it is on the live site: a backup saved from before story 24.5, which the code must not read. */
export const saveOldBackup = (who: UserActor) => ownerDb().update(timeOffSettings).set({ backupId: who.userId });


export const html = async (page: () => Promise<React.ReactNode>) => {
  const stream = await renderToReadableStream(await page());
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
};
