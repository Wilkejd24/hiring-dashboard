import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordHire } from "@/data/access/moves";
import { addOnboardingTask, cancelOnboarding, startOnboarding } from "@/data/access/onboarding";
import { getOnboarding } from "@/data/access/onboarding-reads";
import { acknowledgeTask, getSubmissions, getWelcomeTask, getWelcomeTasks, openTaskFile, submitDetails, tickTask, uploadTaskFile } from "@/data/access/new-hire-tasks";
import { listDocuments } from "@/data/access/documents";
import { issueLinkTx } from "@/data/hiring/applicant-links";
import { saveDetailsTx } from "@/data/hiring/new-hire-tasks";
import { historyKinds } from "@/data/hiring/model";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { companyFile, newHireDetails, onboarding, onboardingTask, applicationHistory } from "@/data/hiring/schema";
import { addDays } from "@/data/hiring/start-date";
import { churchDate } from "@/data/core/church-date";
import { permissions } from "@/data/identity/permissions";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

/** Epic 8 story 8.6 (E08-REQ-40..46, 54): the new hire's own tasks. Synthetic people only. */

const CTX = { ip: "203.0.113.9" };
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89]);
const ADDRESS = "17 Quillfeather Lane";
const CONTACT = "Orsolya Tarnowski";
const PHONE = "555 010 4242";
const DETAILS = {
  preferredName: "Sam",
  address: { line1: ADDRESS, line2: "", city: "Testville", region: "TS", postalCode: "00000" },
  emergency: { name: CONTACT, relationship: "Sister", phone: PHONE },
};
const ENUMS = new Set<string>([...historyKinds, ...permissions, "hired", "acknowledge", "upload", "details", "tick", "applicant"]);

async function setup() {
  setFileStoreForTests(memoryFileStore());
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const ivy = actorFor(await addUser({ email: "ivy@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  const other = await addCandidateOk(hm, role.id, { name: "Una Other", email: "una@example.org" });
  for (const id of [sam, other]) {
    const hired = await recordHire(hm, id, { reason: "Vote", startDate: HIRE_START });
    if (!hired.ok) throw new Error(hired.error.message);
    await startOnboarding(hm, id, { templateId: STARTER_TEMPLATE_ID });
  }
  const upload = await addOnboardingTask(hm, sam, { title: "Photo for your badge", assigneeKind: "new_hire", hireTaskKind: "upload", dueDate: addDays(HIRE_START, -3) });
  const tick = await addOnboardingTask(hm, sam, { title: "Read the parking map", assigneeKind: "new_hire", hireTaskKind: "tick", dueDate: addDays(HIRE_START, -3) });
  if (!upload.ok || !tick.ok) throw new Error("setup failed");
  const token = async (applicationId: string) => (await getDb().transaction((tx) => issueLinkTx(tx, applicationId)))!.token;
  const rows = async (applicationId: string) => {
    const [ob] = await ownerDb().select().from(onboarding).where(eq(onboarding.applicationId, applicationId));
    return ownerDb().select().from(onboardingTask).where(eq(onboardingTask.onboardingId, ob.id));
  };
  // Something to read, or the starter handbook task can't be ticked.
  await ownerDb().update(onboardingTask).set({ details: "Ask at the office for a copy." }).where(eq(onboardingTask.title, "Staff handbook acknowledged"));
  const tasks = await rows(sam);
  const byTitle = (t: string) => tasks.find((r) => r.title === t)!;
  return {
    hm, ivy, sam, other, role,
    tok: await token(sam), otherTok: await token(other),
    handbook: byTitle("Staff handbook acknowledged"),
    detailsTask: byTitle("Emergency contact"),
    uploadTask: upload.data.taskId,
    tickTask: tick.data.taskId,
    otherDetails: (await rows(other)).find((r) => r.title === "Emergency contact")!,
    rows,
  };
}

describe("the new hire's own tasks (story 8.6)", () => {
  let logged: string[] = [];
  beforeEach(async () => {
    await resetDatabase();
    logged = [];
    for (const m of ["error", "warn", "log", "info"] as const) vi.spyOn(console, m).mockImplementation((...a) => void logged.push(JSON.stringify(a)));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    setFileStoreForTests(null);
  });

  it("E08-REQ-40: acknowledging records the time, makes the task Done, and needs the tick", async () => {
    const s = await setup();
    expect((await acknowledgeTask(s.tok, s.handbook.id, false, CTX)).status).toBe(400);
    expect((await acknowledgeTask(s.tok, s.handbook.id, true, CTX)).status).toBe(200);
    const [row] = (await s.rows(s.sam)).filter((r) => r.id === s.handbook.id);
    expect(row).toMatchObject({ state: "done", doneBy: null });
    expect(row.acknowledgedAt).toBeInstanceOf(Date);
    expect(row.doneAt).toBeInstanceOf(Date);
    expect((await acknowledgeTask(s.tok, s.handbook.id, true, CTX)).status).toBe(409);
  });

  it("E08-REQ-45: a Just do it task is ticked", async () => {
    const s = await setup();
    expect((await tickTask(s.tok, s.tickTask, CTX)).status).toBe(200);
    expect((await s.rows(s.sam)).find((r) => r.id === s.tickTask)).toMatchObject({ state: "done", doneBy: null });
    expect((await tickTask(s.tok, s.handbook.id, CTX)).status).toBe(409);
  });

  it("E08-REQ-41: an upload becomes a document of the application and the task is Done; bad files are refused", async () => {
    const s = await setup();
    const bad = await uploadTaskFile(s.tok, s.uploadTask, { name: "photo.exe", bytes: PNG }, CTX);
    expect(bad.status).toBe(400);
    const good = await uploadTaskFile(s.tok, s.uploadTask, { name: "badge.png", bytes: PNG }, CTX);
    expect(good).toMatchObject({ status: 200 });
    const docs = await listDocuments(s.hm, s.sam);
    expect(docs.map((d) => d.fileName)).toContain("badge.png");
    expect((await s.rows(s.sam)).find((r) => r.id === s.uploadTask)).toMatchObject({ state: "done", documentId: good.documentId });
    expect((await uploadTaskFile(s.tok, s.uploadTask, { name: "again.png", bytes: PNG }, CTX)).status).toBe(404);
    // A dead link or another hire's task stores nothing.
    expect((await uploadTaskFile("x".repeat(43), s.uploadTask, { name: "x.png", bytes: PNG }, CTX)).status).toBe(403);
    expect((await uploadTaskFile(s.otherTok, s.uploadTask, { name: "x.png", bytes: PNG }, CTX)).status).toBe(404);
  });

  it("E08-REQ-42, 43: details are sealed, extra fields are dropped, and they can be corrected until start + 30", async () => {
    const s = await setup();
    const bad = await submitDetails(s.tok, s.detailsTask.id, { ...DETAILS, address: { ...DETAILS.address, city: "" } }, CTX);
    expect(bad).toMatchObject({ status: 400, body: { error: { fields: { "address.city": expect.any(String) } } } });
    expect((await submitDetails(s.tok, s.detailsTask.id, { ...DETAILS, ssn: "000-00-0000", emergency: { ...DETAILS.emergency, bank: "none" } }, CTX)).status).toBe(200);
    const [stored] = await ownerDb().select().from(newHireDetails);
    const raw = Buffer.from(stored.sealed).toString("latin1") + JSON.stringify(await ownerDb().select().from(onboardingTask));
    expect(raw).not.toContain(ADDRESS);
    expect(raw).not.toContain(CONTACT);
    const page = await getWelcomeTask(s.tok, s.detailsTask.id, CTX);
    expect(page).toMatchObject({ state: "ok", task: { state: "done", canCorrect: true }, details: { address: { line1: ADDRESS } } });
    expect(JSON.stringify(page)).not.toContain("000-00-0000");
    // A correction replaces them and is recorded in history without values.
    const fixed = { ...DETAILS, address: { ...DETAILS.address, line1: "9 Other Road" } };
    expect((await submitDetails(s.tok, s.detailsTask.id, fixed, CTX)).status).toBe(200);
    expect(await getWelcomeTask(s.tok, s.detailsTask.id, CTX)).toMatchObject({ details: { address: { line1: "9 Other Road" } } });
    const kinds = (await ownerDb().select().from(applicationHistory)).map((h) => h.kind);
    expect(kinds).toContain("onboarding_details_corrected");
    // After the window it is refused.
    // (The link itself ends with the window, story 8.5; the rule is checked here on its own.)
    const late = new Date(`${addDays(HIRE_START, 31)}T18:00:00Z`);
    await expect(getDb().transaction((tx) => saveDetailsTx(tx, s.sam, s.detailsTask.id, fixed, late))).rejects.toThrow(/passed/);
    const lastDay = new Date(`${addDays(HIRE_START, 30)}T18:00:00Z`);
    await expect(getDb().transaction((tx) => saveDetailsTx(tx, s.sam, s.detailsTask.id, fixed, lastDay))).resolves.toMatchObject({ corrected: true });
  });

  it("INV-8: another hire's task id, a staff task and a dead link change nothing", async () => {
    const s = await setup();
    expect((await submitDetails(s.tok, s.otherDetails.id, DETAILS, CTX)).status).toBe(404);
    expect((await submitDetails(s.otherTok, s.detailsTask.id, DETAILS, CTX)).status).toBe(404);
    expect((await submitDetails("x".repeat(43), s.detailsTask.id, DETAILS, CTX)).status).toBe(403);
    expect((await submitDetails(null, s.detailsTask.id, DETAILS, CTX)).status).toBe(403);
    expect(await ownerDb().select().from(newHireDetails)).toHaveLength(0);
    const view = (await getOnboarding(s.hm, s.sam))!;
    const staffTask = view.tasks.find((t) => t.assigneeKind === "hiring_manager")!;
    expect((await tickTask(s.tok, staffTask.id, CTX)).status).toBe(404);
  });

  it("a cancelled onboarding ends the link: every submission is refused and no tasks show", async () => {
    const s = await setup();
    await cancelOnboarding(s.hm, s.sam, { reason: "Withdrew" });
    // Story 8.5 (E08-REQ-38): cancelling onboarding ends the welcome link, so the link itself is refused.
    expect((await tickTask(s.tok, s.tickTask, CTX)).status).toBe(403);
    expect(await getWelcomeTasks(s.tok, CTX)).toMatchObject({ state: "refused" });
  });

  it("E08-REQ-44: managers see the submissions; interviewers get nothing", async () => {
    const s = await setup();
    await submitDetails(s.tok, s.detailsTask.id, DETAILS, CTX);
    await acknowledgeTask(s.tok, s.handbook.id, true, CTX);
    await uploadTaskFile(s.tok, s.uploadTask, { name: "badge.png", bytes: PNG }, CTX);
    const mine = await getSubmissions(s.hm, s.sam);
    expect(mine?.details?.values).toMatchObject({ emergency: { name: CONTACT, phone: "+15550104242" } });
    expect(mine?.acknowledged).toHaveLength(1);
    expect(mine?.uploads.map((u) => u.fileName)).toEqual(["badge.png"]);
    expect(await getSubmissions(s.ivy, s.sam)).toBeNull();
    const view = (await getOnboarding(s.ivy, s.sam))!;
    expect(view.tasks.find((t) => t.id === s.detailsTask.id)).toMatchObject({ state: "done" });
    expect(JSON.stringify(view)).not.toContain(ADDRESS);
    expect(JSON.stringify(view)).not.toContain(CONTACT);
  });

  it("E08-REQ-46, 54: history, the access log and the logs hold ids only, never the details", async () => {
    const s = await setup();
    await submitDetails(s.tok, s.detailsTask.id, DETAILS, CTX);
    await submitDetails(s.tok, s.detailsTask.id, DETAILS, CTX);
    await acknowledgeTask(s.tok, s.handbook.id, true, CTX);
    await uploadTaskFile(s.tok, s.uploadTask, { name: "badge.png", bytes: PNG }, CTX);
    await getSubmissions(s.hm, s.sam);
    const events = await auditEvents();
    const mine = events.filter((e) => e.action.startsWith("new_hire.") || e.action === "onboarding.details.viewed");
    expect(mine.map((e) => e.action)).toEqual(expect.arrayContaining(["new_hire.task_submitted", "onboarding.details.viewed"]));
    for (const e of mine) expect(nonIdDetails(e.details as Record<string, unknown>, ENUMS)).toEqual([]);
    const everything = JSON.stringify([events, await ownerDb().select().from(applicationHistory), logged]);
    for (const secret of [ADDRESS, CONTACT, PHONE, "Testville"]) expect(everything).not.toContain(secret);
    const submitted = events.filter((e) => e.action === "new_hire.task_submitted");
    expect(submitted.length).toBe(4);
  });

  it("E08-REQ-40: the acknowledged file opens only for the cookie's own application", async () => {
    const s = await setup();
    const store = memoryFileStore();
    setFileStoreForTests(store);
    const fileId = uuidv7();
    await store.put(`company/${fileId}`, new TextEncoder().encode("%PDF-1.4 handbook"), { contentType: "application/pdf", size: 17 });
    await ownerDb().insert(companyFile).values({ id: fileId, storageKey: `company/${fileId}`, fileName: "Handbook.pdf", mediaType: "application/pdf", byteSize: 17 });
    await ownerDb().update(onboardingTask).set({ companyFileId: fileId }).where(eq(onboardingTask.id, s.handbook.id));
    const opened = await openTaskFile(s.tok, s.handbook.id, CTX);
    expect(typeof opened === "object" && opened.fileName).toBe("Handbook.pdf");
    expect(await openTaskFile(s.otherTok, s.handbook.id, CTX)).toBe("missing");
    expect(await openTaskFile(null, s.handbook.id, CTX)).toBe("refused");
    expect(churchDate(new Date())).toBeTruthy();
  });
});
