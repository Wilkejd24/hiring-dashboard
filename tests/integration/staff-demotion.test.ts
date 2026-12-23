// Story 19.1: someone who loses `candidate.view` is not offered anywhere in
// hiring, is refused on save, and is told nothing more, even where an old row
// still names them. Every person here is made up.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendNewApplicantAlerts, setRoleAlerts } from "@/src/access/applicant-alerts";
import { getApplication } from "@/src/access/candidates";
import { getInterviewTemplates, saveInterviewTemplate } from "@/src/access/interview-templates";
import { bookInterview, loadScheduleData } from "@/src/access/interviews";
import { recordHire } from "@/src/access/moves";
import { writeNote } from "@/src/access/notes";
import { addOnboardingTask, getOnboarding, saveWelcomeDetails, startOnboarding } from "@/src/access/onboarding";
import { listAssignableUsers, updateOnboardingTask } from "@/src/access/onboarding-templates";
import { getRole } from "@/src/access/roles";
import { saveRoleTeam } from "@/src/access/role-team";
import { getTodayContact } from "@/src/access/today";
import { openDocumentLink, issueDocumentLink, uploadDocument } from "@/src/access/documents";
import { updateUser } from "@/src/access/users";
import { STARTER_TEMPLATE_ID, STARTER_TASKS } from "@/src/hiring/onboarding-template-model";
import { sendMessage, sendMessageNow } from "@/src/access/messages";
import { user } from "@/src/core/schema";
import { calendarConnection, onboardingTemplateTask } from "@/src/hiring/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/src/http/after-response";
import { getDb } from "@/src/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/src/platform/files";
import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { HIRE_START } from "./onboarding-helpers";
import { actorFor, addCandidateOk, addUser, clearEmails, openRole, ownerDb, readEmails, resetDatabase } from "./helpers";

let tasks: AfterResponseTask[] = [];
async function flush() {
  for (const task of tasks.splice(0)) await task();
}
beforeEach(async () => {
  await resetDatabase();
  await clearEmails();
  tasks = [];
  setAfterResponseForTests((task) => tasks.push(task));
  setFileStoreForTests(memoryFileStore());
});
afterEach(() => {
  setAfterResponseForTests(null);
  setFileStoreForTests(null);
  vi.unstubAllEnvs();
});

async function world() {
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const drew = await addUser({ email: "drew@example.org", name: "Drew Panel", appRole: "interviewer" });
  const sol = await addUser({ email: "sol@example.org", name: "Sol Sexton", appRole: "staff" });
  const role = await openRole(hm, "Organist");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  const demote = async () => expect(await updateUser(admin, drew.id, { name: drew.name, appRole: "staff" })).toMatchObject({ ok: true });
  return { admin, hm, drew, sol, role, sam, demote };
}

const team = (leadId: string, memberIds: string[]) => ({ leadId, memberIds, limited: false });
const task = (assigneeUserId: string) => ({ title: "Order a key", details: "", assigneeKind: "user", assigneeUserId, hireTaskKind: null, dueDay: 1, onlyIfMinors: false });
const booking = (interviewerIds: string[]) => ({
  title: "Phone screen",
  startsAt: new Date(Math.floor(Date.now() / 900_000) * 900_000 + 3 * 86_400_000).toISOString(),
  lengthMinutes: 60,
  placeKind: "video",
  place: "https://meet.example.org/x",
  note: "",
  interviewerIds,
  mode: "email",
  force: false,
});

describe("pickers, for Staff and for someone demoted after being added", () => {
  it("offers neither, and refuses both on save; either may still be a first-day contact", async () => {
    const w = await world();
    const none = [w.drew.id, w.sol.id];
    const starterTask = STARTER_TASKS[0].id;

    // Drew is named everywhere while still an interviewer.
    expect(await saveRoleTeam(w.admin, w.role.id, team(w.drew.id, [w.drew.id]))).toMatchObject({ ok: true });
    expect(await saveInterviewTemplate(w.hm, null, { name: "Panel", typeId: "phone", lengthMinutes: 30, place: "", interviewerNote: "", interviewerIds: [w.drew.id] })).toMatchObject({ ok: true });
    expect(await updateOnboardingTask(w.hm, starterTask, task(w.drew.id))).toMatchObject({ ok: true });
    await w.demote();

    const offered = async (ids: string[]) => ids.filter((id) => none.includes(id));
    // Role team and hiring lead.
    expect(await offered((await getRole(w.admin, w.role.id))!.staff.map((s) => s.userId))).toEqual([]);
    for (const id of none) {
      expect(await saveRoleTeam(w.admin, w.role.id, team(id, []))).toMatchObject({ ok: false });
      expect(await saveRoleTeam(w.admin, w.role.id, team("", [id]))).toMatchObject({ ok: false });
    }
    // Interviewers, and interview templates.
    const schedule = await loadScheduleData(w.hm, w.sam);
    expect(schedule.ok && (await offered(schedule.data.staff.map((s) => s.id)))).toEqual([]);
    expect(await offered((await getInterviewTemplates(w.hm)).staff.map((s) => s.id))).toEqual([]);
    expect(await offered((await getInterviewTemplates(w.hm)).templates[0].interviewerIds)).toEqual([]);
    for (const id of none) {
      expect(await bookInterview(w.hm, w.sam, booking([id]))).toMatchObject({ ok: false });
      expect(await saveInterviewTemplate(w.hm, null, { name: "Other", typeId: "phone", lengthMinutes: 30, place: "", interviewerNote: "", interviewerIds: [id] })).toMatchObject({ ok: false });
    }
    // Mentions.
    expect(await offered((await getApplication(w.hm, w.sam))!.mentionable.map((p) => p.userId))).toEqual([]);
    expect(await offered((await getTodayContact(w.hm, w.sam))!.mentionable.map((p) => p.userId))).toEqual([]);
    for (const [id, name] of [[w.drew.id, w.drew.name], [w.sol.id, w.sol.name]]) {
      expect(await writeNote(w.hm, w.sam, { body: `@${name} look`, mentions: [id] })).toMatchObject({ ok: false });
    }
    // Onboarding task owners.
    expect(await offered((await listAssignableUsers(w.hm)).map((u) => u.id))).toEqual([]);
    for (const id of none) expect(await updateOnboardingTask(w.hm, starterTask, task(id))).toMatchObject({ ok: false });

    // The template still names Drew: the hire's copy goes to the hiring manager instead.
    const [kept] = await getDb().select().from(onboardingTemplateTask).where(eq(onboardingTemplateTask.id, starterTask));
    expect(kept.assigneeUserId).toBe(w.drew.id);
    expect(await recordHire(w.hm, w.sam, { reason: "Vote", startDate: HIRE_START })).toMatchObject({ ok: true });
    expect(await startOnboarding(w.hm, w.sam, { templateId: STARTER_TEMPLATE_ID })).toMatchObject({ ok: true });
    const view = (await getOnboarding(w.hm, w.sam))!;
    expect(view.tasks.find((t) => t.title === "Order a key")).toMatchObject({ assigneeKind: "hiring_manager", assigneeUserId: null });
    expect(await offered(view.staff.map((s) => s.id))).toEqual([]);
    for (const id of none) {
      expect(await addOnboardingTask(w.hm, w.sam, { title: "More", details: "", assigneeKind: "user", assigneeUserId: id, hireTaskKind: null, dueDate: HIRE_START })).toMatchObject({ ok: false });
    }

    // The first-day contact may be anyone active.
    expect(view.contacts.map((c) => c.id)).toEqual(expect.arrayContaining(none));
    expect(await saveWelcomeDetails(w.hm, w.sam, { arrivalTime: "09:00", place: "Office", contactUserId: w.sol.id, bring: "", schedule: [] })).toMatchObject({ ok: true });
  });
});

describe("after demotion", () => {
  it("no new-applicant alert or mention email, though the rows still name them", async () => {
    const w = await world();
    expect(await saveRoleTeam(w.admin, w.role.id, team("", [w.drew.id]))).toMatchObject({ ok: true });
    expect(await setRoleAlerts(actorFor(w.drew), w.role.id, true)).toMatchObject({ ok: true });
    // Written before the demotion, sent after it: decided when sending.
    expect(await writeNote(w.hm, w.sam, { body: `@${w.drew.name} look`, mentions: [w.drew.id] })).toMatchObject({ ok: true });
    await w.demote();
    await flush();
    await sendNewApplicantAlerts(w.sam);
    expect((await readEmails()).map((m) => m.to)).not.toContain(w.drew.email);
  });

  it("a held message no longer carries their address as Reply-To", async () => {
    const w = await world();
    vi.stubEnv("MESSAGE_HOLD_SECONDS", "300");
    await getDb().update(user).set({ appRole: "hiring_manager" }).where(eq(user.id, w.drew.id));
    const messageId = uuidv7();
    expect(await sendMessage(actorFor({ ...w.drew, appRole: "hiring_manager" }), w.sam, { messageId, templateId: null, kind: "update", subject: "Hello", body: "Hi Sam" })).toMatchObject({ ok: true });
    await getDb().update(user).set({ appRole: "staff" }).where(eq(user.id, w.drew.id));
    expect(await sendMessageNow(w.hm, messageId)).toMatchObject({ ok: true });
    await flush();
    const mail = (await readEmails()).find((m) => m.to === "sam@example.org") as { replyTo?: string } | undefined;
    expect(mail).toBeDefined();
    expect(mail!.replyTo).not.toBe(w.drew.email);
  });

  it("the admin is told when the person demoted connected the hiring calendar", async () => {
    const w = await world();
    await getDb().insert(calendarConnection).values({ id: uuidv7(), provider: "google", googleEmail: "drew.cal@example.org", scopes: "s", refreshTokenSealed: new Uint8Array([1]), status: "connected", connectedBy: w.drew.id, connectedAt: new Date() });
    expect(await updateUser(w.admin, w.drew.id, { name: w.drew.name, appRole: "staff" })).toMatchObject({ ok: true, data: { connectedHiringCalendar: true } });
    await ownerDb().execute(sql`TRUNCATE TABLE "calendar_connection"`);
  });

  it("a staff file link they were given stops working", async () => {
    const w = await world();
    const uploaded = await uploadDocument(w.hm, w.sam, { name: "resume.txt", bytes: new TextEncoder().encode("Organ since 1999.") });
    if (!uploaded.ok) throw new Error(uploaded.error.message);
    const link = await issueDocumentLink(actorFor(w.drew), uploaded.data.documentId, "inline");
    if (!link.ok) throw new Error(link.error.message);
    const token = link.data.url.split("/").pop()!;
    expect(await openDocumentLink(token, new Date())).toMatchObject({ ok: true });
    await w.demote();
    expect(await openDocumentLink(token, new Date())).toMatchObject({ ok: false, status: 403 });
  });
});
