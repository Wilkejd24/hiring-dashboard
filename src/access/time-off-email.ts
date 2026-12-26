import { eq } from "drizzle-orm";
import { messageEmail } from "@/src/comms/email-body";
import { staffBaseUrl } from "@/src/core/addresses";
import { churchDate } from "@/src/core/church-date";
import { errorFields } from "@/src/core/log";
import { runAfterResponse } from "@/src/http/after-response";
import { getDb, type Tx } from "@/src/platform/db";
import { sendEmail } from "@/src/platform/email";
import { answerers } from "@/src/time-off/model";
import { activePerson, lockTimeOff, readDeciders } from "@/src/time-off/queries";
import { timeOff } from "@/src/time-off/schema";
import { COMMS_ACTOR, recordSystemEvent } from "./index";

/**
 * The two emails of time off (story 24.2): "you have a request" and "you have an answer". Never the days, the note, the
 * reason, or whether it is a yes. Each is sent after the response from what is true by then, so a request taken back or
 * a yes undone at once sends nothing. A failure changes nothing about the request.
 */

type Email = { to: string; userId: string; subject: string; lines: string[]; key: string };

async function send(id: string, kind: "request" | "answer", find: (tx: Tx) => Promise<Email | null>): Promise<void> {
  try {
    const base = staffBaseUrl();
    if (!base) return console.error("time_off_email.failed", { id, kind, missing: "BETTER_AUTH_URL" });
    const email = await getDb().transaction(async (tx) => {
      const found = await find(tx);
      if (found) await recordSystemEvent(tx, COMMS_ACTOR, { action: `time_off_email.${kind}`, record: { type: "time_off", id }, details: { recipientUserId: found.userId } });
      return found;
    });
    if (!email) return;
    await sendEmail({ ...messageEmail(email.to, email.subject, [...email.lines, `Open the staff portal:\n${base}/`].join("\n\n")), idempotencyKey: email.key });
  } catch (error) {
    console.error("time_off_email.failed", { id, kind, ...errorFields(error) });
  }
}

/** To whoever it waits for now: the backup while the approver is off. */
export const sendRequestEmail = (id: string, now: Date = new Date()) =>
  send(id, "request", async (tx) => {
    const row = await lockTimeOff(tx, id);
    const deciders = row?.state === "asked" ? await readDeciders(tx, churchDate(now)) : null;
    const [to] = row && deciders ? answerers(row.personId, deciders) : [];
    const [person, reader] = row && to ? [await activePerson(tx, row.personId), await activePerson(tx, to.id)] : [null, null];
    if (!to || !person || !reader) return null;
    return { to: reader.email, userId: to.id, subject: "You have a time off request", lines: [`${person.name} has asked for time off. You can answer on Home.`], key: `time-off-request:${id}:${to.id}` };
  });

/** Once for each different answer: the same yes again after an Undo is not emailed twice; a no, or a yes to other days, is. */
export const sendAnswerEmail = (id: string) =>
  send(id, "answer", async (tx) => {
    const row = await lockTimeOff(tx, id);
    if (!row || (row.state !== "yes" && row.state !== "no") || row.emailedState === row.state) return null;
    const person = await activePerson(tx, row.personId);
    if (!person) return null;
    await tx.update(timeOff).set({ emailedState: row.state }).where(eq(timeOff.id, id));
    return { to: person.email, userId: row.personId, subject: "You have an answer about your time off", lines: ["Your time off request has an answer. You can read it on Home."], key: `time-off-answer:${id}:${row.answeredAt?.getTime()}` };
  });

export const sendRequestEmailLater = (id: string) => runAfterResponse(() => sendRequestEmail(id));
export const sendAnswerEmailLater = (id: string) => runAfterResponse(() => sendAnswerEmail(id));
