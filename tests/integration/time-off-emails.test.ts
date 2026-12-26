// Epic 24, story 24.2: the two emails.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { undoYes } from "@/src/access/time-off-answering";
import { changeAsked, takeBackAsked } from "@/src/access/time-off-asking";
import { getMyTimeOff } from "@/src/access/time-off-views";
import { setAfterResponseForTests } from "@/src/http/after-response";
import * as email from "@/src/platform/email";
import { auditEvents, readEmails } from "./helpers";
import { NOW, NOTE, unwrap, input, ask, yes, no, waitingFor, runLater, setUp, makePeople, avery, marlow, robin, indra, dropLater } from "./time-off-people";


beforeEach(makePeople);
afterEach(() => setAfterResponseForTests(null));

describe("the two emails", () => {
  beforeEach(setUp);

  it("one for a request and one for an answer, with no days, note or reason", async () => {
    const r = await ask(robin, "2027-07-12", "2027-07-16", { note: NOTE });
    await runLater();
    unwrap(await no(avery, r));
    await runLater();
    const emails = await readEmails();
    expect(emails.map((e) => [e.to, e.subject])).toEqual([
      ["avery@example.org", "You have a time off request"],
      ["robin@example.org", "You have an answer about your time off"],
    ]);
    expect(JSON.stringify(emails)).not.toMatch(/Quillfeather|July|2027-07|Three of us/);
  });

  it("goes to the backup while the approver is off, and nowhere when it was taken back first", async () => {
    unwrap(await yes(marlow, await ask(avery, "2027-07-06")));
    dropLater();
    const { sendRequestEmail } = await import("@/src/access/time-off-email");
    const r = await ask(robin, "2027-07-12");
    await sendRequestEmail(r.id, NOW);
    expect((await readEmails()).map((e) => e.to)).toEqual(["marlow@example.org"]);
    const gone = await ask(robin, "2027-07-13");
    unwrap(await takeBackAsked(robin, gone.id, gone.stamp));
    await sendRequestEmail(gone.id, NOW);
    expect(await readEmails()).toHaveLength(1);
  });

  it("after an Undo the same yes is not emailed again, and a no is", async () => {
    const r = await ask(robin, "2027-07-12");
    dropLater();
    const undo = async (a: { id: string; stamp: string }) => unwrap(await undoYes(avery, a.id, a.stamp, new Date()));
    const first = unwrap(await yes(avery, r));
    await runLater();
    const again = unwrap(await yes(avery, await undo(first)));
    await runLater();
    expect(await readEmails()).toHaveLength(1);
    unwrap(await no(avery, await undo(again)));
    await runLater();
    expect(await readEmails()).toHaveLength(2);
    // Undone before the email went: nothing is sent until there is an answer, and then it is.
    const other = await ask(indra, "2027-07-12");
    dropLater();
    const back = await undo(unwrap(await yes(avery, other)));
    await runLater();
    expect(await readEmails()).toHaveLength(2);
    unwrap(await yes(avery, back));
    await runLater();
    expect(await readEmails()).toHaveLength(3);
  });

  it("a yes to days changed after an Undo is a new answer, and is emailed", async () => {
    const keys = vi.spyOn(email, "sendEmail");
    const r = await ask(robin, "2027-07-12");
    const first = unwrap(await yes(avery, r));
    await runLater();
    const undone = unwrap(await undoYes(avery, r.id, first.stamp, new Date()));
    const changed = unwrap(await changeAsked(robin, r.id, undone.stamp, input("2027-07-19"), NOW));
    unwrap(await yes(avery, changed));
    await runLater();
    expect((await readEmails()).filter((e) => e.to === "robin@example.org")).toHaveLength(2);
    // The mail service drops a second email with a key it has seen.
    const sent = keys.mock.calls.map(([m]) => m.idempotencyKey);
    expect(new Set(sent).size).toBe(sent.length);
    keys.mockRestore();
  });

  it("no log line holds a note, a reason, a day or an address", async () => {
    const r = await ask(robin, "2027-07-12", "2027-07-16", { note: NOTE });
    await runLater();
    await waitingFor(avery);
    unwrap(await no(avery, r));
    await runLater();
    await getMyTimeOff(robin, null, NOW);
    const lines = (await auditEvents()).filter((e) => e.action.startsWith("time_off"));
    expect(lines.map((e) => e.action)).toEqual(expect.arrayContaining(["time_off.asked", "time_off.said_no", "time_off_email.request", "time_off_email.answer", "time_off.home_listed"]));
    expect(JSON.stringify(lines)).not.toMatch(/Quillfeather|2027-07-1|Three of us|@/);
  });
});
