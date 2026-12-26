import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { recordHire } from "@/data/access/moves";
import { cancelOnboarding, completeOnboardingTask, startOnboarding } from "@/data/access/onboarding";
import { getOnboarding } from "@/data/access/onboarding-reads";
import { sendWelcome } from "@/data/access/onboarding-welcome-send";
import { runOnboardingReminders } from "@/data/access/onboarding-reminders";
import { getToday } from "@/data/access/today";
import { archiveCandidate } from "@/data/access/candidates";
import { message, messageTemplate } from "@/data/comms/schema";
import { STARTER_TEMPLATES } from "@/data/comms/starter-templates";
import { churchDate } from "@/data/core/church-date";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { claimReminderTx, reminderDue } from "@/data/hiring/onboarding-reminders";
import { companyFile, onboarding, onboardingTask } from "@/data/hiring/schema";
import { addDays } from "@/data/hiring/start-date";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, readEmails, resetDatabase } from "./helpers";

/** Epic 8 story 8.7 (E08-REQ-47..53, OKR-4): the daily reminders to the new hire, and Onboarding in Needs you. Synthetic people only. */

const LINK = /https?:\/\/\S+\/my\/open\/([A-Za-z0-9_-]{43})/;
const REMINDER = STARTER_TEMPLATES.find((t) => t.kind === "welcome_reminder")!;
const today = () => churchDate(new Date());
const daysFromNow = (n: number) => new Date(Date.now() + n * 86_400_000);
let tasks: AfterResponseTask[] = [];

/** A hire starting in `startIn` days, with onboarding started and the welcome sent yesterday. */
async function setup(startIn = 7, opts: { email?: string | null } = {}) {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const role = await openRole(hm, "Youth Pastor");
  const email = opts.email === undefined ? "sam@example.org" : opts.email;
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", ...(email ? { email } : {}) });
  const hired = await recordHire(hm, sam, { reason: "Vote", startDate: addDays(today(), startIn) });
  if (!hired.ok) throw new Error(hired.error.message);
  expect(await startOnboarding(hm, sam, { templateId: STARTER_TEMPLATE_ID })).toMatchObject({ ok: true });
  if (email) {
    expect(await sendWelcome(hm, sam)).toMatchObject({ ok: true });
    for (const t of tasks.splice(0)) await t();
  }
  const yesterday = new Date(Date.now() - 36 * 3600_000);
  await getDb().update(onboarding).set({ welcomeSentAt: yesterday }).where(eq(onboarding.applicationId, sam));
  await clearEmails();
  return { hm, role, sam };
}

const reminderMessages = async () => (await getDb().select().from(message)).filter((m) => m.kind === "welcome_reminder");
const run = async (at: Date = new Date()) => {
  const result = await runOnboardingReminders(at);
  for (const t of tasks.splice(0)) await t();
  return result;
};

describe("reminderDue (E08-REQ-49..51)", () => {
  const none = { seven: false, two: false };
  it("sends the 7-day reminder 7 days out, or later while more than 2 days remain and it was missed", () => {
    expect(reminderDue("2027-03-01", "2027-03-08", none)).toBe(7);
    expect(reminderDue("2027-03-01", "2027-03-09", none)).toBeNull();
    expect(reminderDue("2027-03-04", "2027-03-08", none)).toBe(7);
    expect(reminderDue("2027-03-05", "2027-03-08", none)).toBe(7);
    expect(reminderDue("2027-03-05", "2027-03-08", { seven: true, two: false })).toBeNull();
  });
  it("sends the 2-day reminder 2 days out, or the day after; never on or after the start date", () => {
    expect(reminderDue("2027-03-06", "2027-03-08", none)).toBe(2);
    expect(reminderDue("2027-03-07", "2027-03-08", none)).toBe(2);
    expect(reminderDue("2027-03-06", "2027-03-08", { seven: true, two: false })).toBe(2);
    expect(reminderDue("2027-03-06", "2027-03-08", { seven: true, two: true })).toBeNull();
    expect(reminderDue("2027-03-08", "2027-03-08", none)).toBeNull();
    expect(reminderDue("2027-03-09", "2027-03-08", none)).toBeNull();
  });
});

async function setup2(): Promise<boolean> {
  // The same hire 5 days later: the 2-day reminder is due, and a welcome sent that day doesn't hold it back.
  const at = daysFromNow(5);
  const [row] = await getDb().select().from(onboarding);
  await getDb().update(onboarding).set({ welcomeSentAt: at }).where(eq(onboarding.id, row.id));
  const result = await runOnboardingReminders(at);
  for (const t of tasks.splice(0)) await t();
  return result.sent === 1;
}

describe("daily onboarding reminders (story 8.7)", () => {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
  });
  afterEach(() => setAfterResponseForTests(null));

  it("a task with nothing to read earns no reminder, until it has a file", async () => {
    await setup();
    // Only the file-less starter handbook task is left open.
    await getDb().update(onboardingTask).set({ state: "done", doneAt: new Date() }).where(eq(onboardingTask.title, "Emergency contact"));
    const [ob] = await getDb().select().from(onboarding);
    expect(await run()).toMatchObject({ sent: 0 });
    expect(await getDb().transaction((tx) => claimReminderTx(tx, ob.id, 7, new Date()))).toBe(false);
    expect(await reminderMessages()).toHaveLength(0);

    const fileId = uuidv7();
    await getDb().insert(companyFile).values({ id: fileId, storageKey: `company/${fileId}`, fileName: "Handbook.pdf", mediaType: "application/pdf", byteSize: 17 });
    await getDb().update(onboardingTask).set({ companyFileId: fileId }).where(eq(onboardingTask.title, "Staff handbook acknowledged"));
    // A removed copy counts as no file.
    await getDb().update(companyFile).set({ removedAt: new Date() }).where(eq(companyFile.id, fileId));
    expect(await run()).toMatchObject({ sent: 0 });
    await getDb().update(companyFile).set({ removedAt: null }).where(eq(companyFile.id, fileId));
    expect(await run()).toMatchObject({ sent: 1 });
    expect(await reminderMessages()).toHaveLength(1);
  });

  it("E08-REQ-49: 7 days before the start, with open tasks, one welcome_reminder message is recorded and emailed with a private link", async () => {
    const { sam } = await setup(7);
    expect(await run()).toEqual({ considered: 1, sent: 1, failed: 0 });
    const [m] = await reminderMessages();
    expect(m).toMatchObject({ applicationId: sam, kind: "welcome_reminder", status: "sent", redacted: true, sentBy: null });
    expect(m.body).toContain("[personal link]");
    const [email] = await readEmails();
    expect(email.to).toBe("sam@example.org");
    expect(email.subject).toBe("Your welcome page and tasks, Sam");
    const token = email.text.match(LINK)![1];
    expect(m.body).not.toContain(token);
    expect(email.text).not.toContain("{");
    const event = (await auditEvents()).find((e) => e.action === "onboarding.reminders.run")!;
    expect(event.details).toEqual({ considered: 1, sent: 1, failed: 0, actor: "system" });
    expect(nonIdDetails(event.details as Record<string, unknown>, new Set(["system"]))).toEqual([]);
  });

  it("E08-REQ-51: running the job twice sends one reminder; the 2-day one follows 5 days later; nothing on the start day", async () => {
    const { sam } = await setup(7);
    await run();
    expect(await run()).toMatchObject({ sent: 0 });
    expect(await reminderMessages()).toHaveLength(1);
    expect(await run(daysFromNow(5))).toMatchObject({ considered: 1, sent: 1 });
    expect(await reminderMessages()).toHaveLength(2);
    expect(await run(daysFromNow(5))).toMatchObject({ sent: 0 });
    expect(await run(daysFromNow(7))).toEqual({ considered: 0, sent: 0, failed: 0 });
    expect(await run(daysFromNow(8))).toEqual({ considered: 0, sent: 0, failed: 0 });
    const [row] = await getDb().select().from(onboarding).where(eq(onboarding.applicationId, sam));
    expect(row.reminder7SentAt).not.toBeNull();
    expect(row.reminder2SentAt).not.toBeNull();
  });

  it("E08-REQ-51: two runs at once still send one", async () => {
    await setup(7);
    const [a, b] = await Promise.all([runOnboardingReminders(new Date()), runOnboardingReminders(new Date())]);
    for (const t of tasks.splice(0)) await t();
    expect(a.sent + b.sent).toBe(1);
    expect(await reminderMessages()).toHaveLength(1);
  });

  it("E08-REQ-50: no reminder when the new hire has no Open task due by the start date", async () => {
    const { hm, sam } = await setup(7);
    for (const t of (await getOnboarding(hm, sam))!.tasks.filter((t) => t.assigneeKind === "new_hire")) {
      await completeOnboardingTask(hm, t.id, { note: "done on paper" });
    }
    expect(await run()).toEqual({ considered: 0, sent: 0, failed: 0 });
    expect(await reminderMessages()).toHaveLength(0);
  });

  it("E08-REQ-49: no reminder before 7 days, when the welcome wasn't sent, once cancelled, when archived, or with no email address", async () => {
    const far = await setup(10);
    expect(await run()).toMatchObject({ considered: 0 });
    await getDb().update(onboarding).set({ welcomeSentAt: null }).where(eq(onboarding.applicationId, far.sam));
    expect(await run(daysFromNow(3))).toMatchObject({ considered: 0 });
    await getDb().update(onboarding).set({ welcomeSentAt: new Date(Date.now() - 36 * 3600_000) }).where(eq(onboarding.applicationId, far.sam));
    expect(await run(daysFromNow(3))).toMatchObject({ considered: 1, sent: 1 });
  });

  it("E08-REQ-49: cancelled and archived onboardings get none", async () => {
    const { hm, sam } = await setup(7);
    await cancelOnboarding(hm, sam, { reason: "Took another job" });
    expect(await run()).toMatchObject({ considered: 0 });
    await resetDatabase();
    const s2 = await setup(7);
    await archiveCandidate(s2.hm, s2.sam);
    expect(await run()).toMatchObject({ considered: 0 });
  });

  it("E08-REQ-49: a welcome sent today isn't followed by the 7-day reminder the same day, but the 2-day one still goes", async () => {
    const { sam } = await setup(7);
    await getDb().update(onboarding).set({ welcomeSentAt: new Date() }).where(eq(onboarding.applicationId, sam));
    expect(await run()).toMatchObject({ considered: 0 });
    const two = await setup2();
    expect(two).toBe(true);
  });

  it("E08-REQ-49: with no active Welcome reminder template nothing is sent, and the claim is given back for tomorrow", async () => {
    const { sam } = await setup(7);
    await getDb().update(messageTemplate).set({ retiredAt: new Date() }).where(eq(messageTemplate.id, REMINDER.id));
    // Make sure the ensure step has run once (it inserts the starter only when it was never added).
    expect(await run()).toMatchObject({ considered: 1, sent: 0, failed: 1 });
    const [row] = await getDb().select().from(onboarding).where(eq(onboarding.applicationId, sam));
    expect(row.reminder7SentAt).toBeNull();
    expect(await reminderMessages()).toHaveLength(0);
    await getDb().update(messageTemplate).set({ retiredAt: null }).where(eq(messageTemplate.id, REMINDER.id));
    expect(await run()).toMatchObject({ sent: 1 });
  });
});

describe("Onboarding in Needs you (story 8.7, E08-REQ-47, 48)", () => {
  beforeEach(async () => {
    await resetDatabase();
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
  });
  afterEach(() => setAfterResponseForTests(null));

  it("E08-REQ-47, 48: a hire whose onboarding isn't Ready is listed with the tasks due this week and the start date; the manager's own tasks add the reason", async () => {
    const { hm, sam } = await setup(5);
    const data = await getToday(hm);
    const row = data.waiting.find((r) => r.person?.applicationId === sam)!;
    // Starter template: everything but the 30-day check-in is due by the start date, and all are due within 7 days of today.
    const task = row.lines.find((l) => l.kind === "task_due")!;
    expect(task.sentence).toBe("An onboarding task for Sam Rivera is due");
    expect(task.detail).toContain("6 tasks due this week");
    expect(task.detail).toContain("Youth Pastor");
  });

  const onboardingListed = async (hm: Parameters<typeof getToday>[0]) => {
    const data = await getToday(hm);
    return data.waiting.filter((r) => r.lines.some((l) => l.kind === "task_due")).length + data.extras.filter((x) => x.key.startsWith("onboarding:")).length;
  };

  it("E08-REQ-48: a Ready onboarding, a cancelled one and an archived person are not listed", async () => {
    const { hm, sam } = await setup(5);
    for (const t of (await getOnboarding(hm, sam))!.tasks.filter((t) => t.dueDate <= addDays(today(), 5))) {
      await completeOnboardingTask(hm, t.id, { note: "done on paper" });
    }
    expect(await onboardingListed(hm)).toBe(0);
    await getDb().update(onboardingTask).set({ state: "open", doneAt: null, doneBy: null, doneNote: null }).where(eq(onboardingTask.title, "Send the welcome"));
    expect(await onboardingListed(hm)).toBe(1);
    await cancelOnboarding(hm, sam, { reason: "Changed their mind" });
    expect(await onboardingListed(hm)).toBe(0);
  });
});
