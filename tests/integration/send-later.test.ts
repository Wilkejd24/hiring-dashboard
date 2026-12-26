import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

/**
 * Epic 16, story 9: a message set to send later is released by the tick's quarter-hour run, held (not sent) when it no
 * longer makes sense, and can carry files from the application's documents or the company files.
 */

const { jobsForCron, TICK_CRON } = await import("@/worker");
const { memoryFileStore, setFileStoreForTests } = await import("@/data/platform/files");
const { listAttachableFiles, listMessages, rescheduleMessage, runMessageRelease, sendMessage, sendMessageNow } = await import("@/data/access/messages");
const { uploadDocument, removeDocument } = await import("@/data/access/documents");
const { archiveCandidate, unarchiveCandidate } = await import("@/data/access/candidates");
const { declineApplication, reopenApplication } = await import("@/data/access/moves");
const { deleteApplicationDataTx } = await import("@/data/hiring/purge-delete");
const { message, messageAttachment } = await import("@/data/comms/schema");
const { companyFile } = await import("@/data/hiring/schema");
const { person } = await import("@/data/core/schema");
const { ATTACHMENTS_TOO_BIG } = await import("@/data/comms/attachment-limits");
const { SEND_LATER_TIMES, SEND_LATER_TOO_SOON, SEND_LATER_WINDOW, sendLaterInstant } = await import("@/data/comms/send-later");
const { churchDate, shiftChurchDate } = await import("@/data/comms/model");
const { getDb } = await import("@/data/platform/db");
const { actorFor, addCandidateOk, addUser, clearEmails, openRole, ownerDb, readEmails, resetDatabase } = await import("./helpers");

const PDF = new TextEncoder().encode("%PDF-1.4\nhello");
const tomorrow = () => shiftChurchDate(churchDate(new Date()), 1);
const at = (time = "09:00") => {
  const r = sendLaterInstant({ date: tomorrow(), time });
  if (!r.ok) throw new Error(r.message);
  return r.at;
};
const after = (d: Date) => new Date(d.getTime() + 60_000);

async function setup() {
  const hm = actorFor(await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, role, sam };
}

const draft = (extra: Record<string, unknown> = {}) => ({
  messageId: uuidv7(),
  templateId: null,
  kind: "update",
  subject: "Hello",
  body: "Hi Sam",
  sendLater: { date: tomorrow(), time: "09:00" },
  ...extra,
});

async function schedule(hm: ReturnType<typeof actorFor>, app: string, extra: Record<string, unknown> = {}) {
  const result = await sendMessage(hm, app, draft(extra));
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.data;
}

const one = async (id: string) => (await ownerDb().select().from(message).where(eq(message.id, id)))[0];

beforeAll(async () => {
  await resetDatabase();
});
beforeEach(async () => {
  await resetDatabase();
  await clearEmails();
  setFileStoreForTests(memoryFileStore());
});
afterEach(() => setFileStoreForTests(null));
afterAll(() => setFileStoreForTests(null));

describe("send later times", () => {
  it("every offered time is one the tick runs the release for, with no held-message signal", () => {
    // A summer and a winter day.
    for (const date of ["2027-01-15", "2027-07-15"]) {
      for (const { value } of SEND_LATER_TIMES) {
        const r = sendLaterInstant({ date, time: value }, new Date(`${shiftChurchDate(date, -1)}T12:00:00Z`));
        if (!r.ok) throw new Error(`${date} ${value}: ${r.message}`);
        expect(jobsForCron(TICK_CRON, r.at.getTime(), null).map((j) => j.name)).toContain("message_release");
      }
    }
    expect([SEND_LATER_TIMES[0].label, SEND_LATER_TIMES.at(-1)!.label]).toEqual(["7:00 AM", "9:45 PM"]);
  });

  it("refuses night times, off-quarter times and the past", async () => {
    const { hm, sam } = await setup();
    for (const [sendLater, text] of [
      [{ date: tomorrow(), time: "22:00" }, SEND_LATER_WINDOW],
      [{ date: tomorrow(), time: "06:45" }, SEND_LATER_WINDOW],
      [{ date: tomorrow(), time: "09:05" }, SEND_LATER_WINDOW],
      [{ date: shiftChurchDate(tomorrow(), -5), time: "09:00" }, SEND_LATER_TOO_SOON],
    ] as const) {
      const result = await sendMessage(hm, sam, draft({ sendLater }));
      expect(result.ok ? null : result.error.fields?.sendLater).toBe(text);
    }
    expect(await ownerDb().select().from(message)).toHaveLength(0);
  });
});

describe("release and hold", () => {
  it("waits for its time, then goes once", async () => {
    const { hm, sam } = await setup();
    const sent = await schedule(hm, sam);
    expect(sent.status).toBe("scheduled");
    expect(await runMessageRelease(new Date(at().getTime() - 60_000), { intervalMs: 0 })).toMatchObject({ released: 0 });
    expect(await runMessageRelease(after(at()), { intervalMs: 0 })).toMatchObject({ released: 1 });
    expect(await runMessageRelease(after(at()), { intervalMs: 0 })).toMatchObject({ released: 0 });
    expect(await readEmails()).toHaveLength(1);
  });

  it("holds a decision message once the decision is reopened, and never sends it", async () => {
    const { hm, sam } = await setup();
    expect((await declineApplication(hm, sam, { reason: "Not a fit" })).ok).toBe(true);
    const { messageId } = await schedule(hm, sam, { kind: "decision" });
    expect((await reopenApplication(hm, sam, { reason: "Looking again" })).ok).toBe(true);
    await runMessageRelease(after(at()), { intervalMs: 0 });
    expect(await one(messageId)).toMatchObject({ status: "scheduled", heldReason: "no_decision" });
    const now = await sendMessageNow(hm, messageId);
    expect(now.ok ? "" : now.error.message).toBe("Held, not sent: the decision was reopened.");
    expect((await rescheduleMessage(hm, messageId, { date: tomorrow(), time: "10:00" })).ok).toBe(false);
    expect(await readEmails()).toHaveLength(0);
  });

  it("holds an update when the outcome or the address changed", async () => {
    const { hm, sam, role } = await setup();
    const lee = await addCandidateOk(hm, role.id, { name: "Lee Park", email: "lee@example.org" });
    const first = await schedule(hm, sam);
    const second = await schedule(hm, lee);
    expect((await declineApplication(hm, sam, { reason: "Not a fit" })).ok).toBe(true);
    await ownerDb().update(person).set({ email: "lee.new@example.org" }).where(eq(person.email, "lee@example.org"));
    await runMessageRelease(after(at()), { intervalMs: 0 });
    expect((await one(first.messageId)).heldReason).toBe("outcome_changed");
    expect((await one(second.messageId)).heldReason).toBe("address_changed");
    expect(await readEmails()).toHaveLength(0);
  });

  it("holds an archived candidate's message; after Unarchive a new time releases it", async () => {
    const { hm, sam } = await setup();
    const { messageId } = await schedule(hm, sam);
    expect((await archiveCandidate(hm, sam)).ok).toBe(true);
    await runMessageRelease(after(at()), { intervalMs: 0 });
    expect((await one(messageId)).heldReason).toBe("archived");
    expect((await unarchiveCandidate(hm, sam)).ok).toBe(true);
    const moved = await rescheduleMessage(hm, messageId, { date: tomorrow(), time: "10:00" });
    expect(moved.ok).toBe(true);
    expect(await one(messageId)).toMatchObject({ heldReason: null });
    expect(await runMessageRelease(after(at("10:00")), { intervalMs: 0 })).toMatchObject({ released: 1 });
  });
});

describe("attachments", () => {
  async function files(hm: ReturnType<typeof actorFor>, app: string) {
    const uploaded = await uploadDocument(hm, app, { name: "offer.pdf", bytes: PDF });
    if (!uploaded.ok) throw new Error(uploaded.error.message);
    return uploaded.data.documentId;
  }

  it("sends the chosen files' bytes and records them", async () => {
    const { hm, sam } = await setup();
    const documentId = await files(hm, sam);
    expect(await listAttachableFiles(hm, sam)).toMatchObject([{ source: "document", id: documentId, fileName: "offer.pdf" }]);
    await schedule(hm, sam, { attachments: [{ source: "document", id: documentId }] });
    await runMessageRelease(after(at()), { intervalMs: 0 });
    const [email] = (await readEmails()) as unknown as { attachments: { filename: string; content: string }[] }[];
    expect(email.attachments).toMatchObject([{ filename: "offer.pdf", content: Buffer.from(PDF).toString("base64") }]);
    expect((await listMessages(hm, sam))[0].attachments).toEqual([{ fileName: "offer.pdf", sizeBytes: PDF.byteLength }]);
  });

  it("refuses another candidate's document and files too big together", async () => {
    const { hm, sam, role } = await setup();
    const lee = await addCandidateOk(hm, role.id, { name: "Lee Park", email: "lee@example.org" });
    const theirs = await files(hm, lee);
    const refused = await sendMessage(hm, sam, draft({ attachments: [{ source: "document", id: theirs }] }));
    expect(refused.ok).toBe(false);
    const big = uuidv7();
    await ownerDb()
      .insert(companyFile)
      .values({ id: big, storageKey: `company/${big}`, fileName: "big.pdf", mediaType: "application/pdf", byteSize: 16 * 1024 * 1024 });
    const tooBig = await sendMessage(hm, sam, draft({ attachments: [{ source: "company", id: big }] }));
    expect(tooBig.ok ? "" : tooBig.error.fields?.attachments).toBe(ATTACHMENTS_TOO_BIG);
  });

  it("holds a message whose file was removed", async () => {
    const { hm, sam } = await setup();
    const documentId = await files(hm, sam);
    const { messageId } = await schedule(hm, sam, { attachments: [{ source: "document", id: documentId }] });
    expect((await removeDocument(hm, documentId)).ok).toBe(true);
    await runMessageRelease(after(at()), { intervalMs: 0 });
    expect((await one(messageId)).heldReason).toBe("file_removed");
    expect(await readEmails()).toHaveLength(0);
  });

  it("the permanent delete removes the attachment rows", async () => {
    const { hm, sam } = await setup();
    const documentId = await files(hm, sam);
    await schedule(hm, sam, { attachments: [{ source: "document", id: documentId }] });
    await getDb().transaction((tx) => deleteApplicationDataTx(tx, sam));
    expect(await ownerDb().select().from(messageAttachment)).toHaveLength(0);
    expect(await ownerDb().select().from(message)).toHaveLength(0);
  });
});
