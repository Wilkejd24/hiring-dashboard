import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { archiveCandidate, deleteCandidate, getApplication } from "@/data/access/candidates";
import { recordHire } from "@/data/access/moves";
import {
  addOnboardingTask,
  cancelOnboarding,
  changeStartDate,
  completeOnboardingTask,
  editOnboardingTask,
  skipOnboardingTask,
  startOnboarding,
} from "@/data/access/onboarding";
import { getOnboarding } from "@/data/access/onboarding-reads";
import { placeLegalHold } from "@/data/access/records";
import { changeRoleStatus } from "@/data/access/roles";
import { historyKinds } from "@/data/hiring/model";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { addDays } from "@/data/hiring/start-date";
import { onboarding, onboardingTask, onboardingTemplate, onboardingTemplateTask } from "@/data/hiring/schema";
import { permissions } from "@/data/identity/permissions";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

/** Epic 8 story 8.4 (E08-REQ-22..31, 54..56, OKR-4): start onboarding from a template and keep the checklist. Synthetic people only. */

async function setup(flags: { worksWithMinors?: boolean } = {}) {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const ivyRow = await addUser({ email: "ivy@example.org", name: "Ivy Interviewer", appRole: "interviewer" });
  const ivy = actorFor(ivyRow);
  const role = await openRole(hm, "Youth Pastor", flags);
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  const hired = await recordHire(hm, sam, { reason: "Vote", startDate: HIRE_START });
  if (!hired.ok) throw new Error(hired.error.message);
  return { hm, ivy, ivyId: ivyRow.id, role, sam };
}

const ENUMS = new Set<string>([...historyKinds, ...permissions, "added", "edited", "reassigned", "done", "skipped", "hired"]);
const STARTER = { templateId: STARTER_TEMPLATE_ID };
const tasksOf = async (sam: string, hm: Awaited<ReturnType<typeof setup>>["hm"]) => (await getOnboarding(hm, sam))!.tasks;

describe("start onboarding (story 8.4)", () => {
  beforeEach(resetDatabase);

  it("E08-REQ-22, 23: copies the template's tasks, each due on the start date plus its due day, leaving out tasks that don't fit the role", async () => {
    const { hm, sam } = await setup();
    expect(await startOnboarding(hm, sam, STARTER)).toMatchObject({ ok: true, data: { taskCount: 9, leftOut: 1 } });
    const tasks = await tasksOf(sam, hm);
    expect(tasks.map((t) => t.title)).not.toContain("Child-safety policy acknowledged");
    const welcome = tasks.find((t) => t.title === "Send the welcome")!;
    expect(welcome.dueDate).toBe(addDays(HIRE_START, -14));
    expect(tasks.find((t) => t.title === "30-day check-in")!.dueDate).toBe(addDays(HIRE_START, 30));
    expect(tasks.map((t) => t.dueDate)).toEqual([...tasks.map((t) => t.dueDate)].sort());
    expect(tasks.every((t) => t.state === "open")).toBe(true);
    const view = (await getOnboarding(hm, sam))!;
    expect(view).toMatchObject({ status: "active", templateName: "New staff member" });
  });

  it("E08-REQ-23: a role that works with minors keeps the minors-only task", async () => {
    const { hm, sam } = await setup({ worksWithMinors: true });
    expect(await startOnboarding(hm, sam, STARTER)).toMatchObject({ ok: true, data: { taskCount: 11, leftOut: 0 } });
    expect((await tasksOf(sam, hm)).map((t) => t.title)).toContain("Child-safety policy acknowledged");
  });

  it("a works-with-minors role gets one Background check task for the hiring manager, due on the start date, when the template has none", async () => {
    const { hm, sam } = await setup({ worksWithMinors: true });
    await startOnboarding(hm, sam, STARTER);
    const checks = (await tasksOf(sam, hm)).filter((t) => t.title === "Background check");
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ assigneeKind: "hiring_manager", assigneeUserId: null, hireTaskKind: null, dueDate: HIRE_START, state: "open" });
    expect((await getOnboarding(hm, sam))!.readiness.ready).toBe(false);
  });

  it("a template that already has a background-check task gets no second one, and a late one is due by the start date", async () => {
    const { hm, sam } = await setup({ worksWithMinors: true });
    await getDb()
      .update(onboardingTemplateTask)
      .set({ title: "Run the background check", dueDay: 10 })
      .where(and(eq(onboardingTemplateTask.templateId, STARTER_TEMPLATE_ID), eq(onboardingTemplateTask.title, "First-day welcome")));
    expect(await startOnboarding(hm, sam, STARTER)).toMatchObject({ ok: true, data: { taskCount: 10 } });
    const checks = (await tasksOf(sam, hm)).filter((t) => /background check/i.test(t.title));
    expect(checks.map((t) => [t.title, t.dueDate])).toEqual([["Run the background check", HIRE_START]]);
  });

  it("the new hire's own background-check task does not count: the staff task is still added, and theirs keeps its date", async () => {
    const { hm, sam } = await setup({ worksWithMinors: true });
    await getDb()
      .update(onboardingTemplateTask)
      .set({ title: "Submit your background check form", dueDay: 10 })
      .where(and(eq(onboardingTemplateTask.templateId, STARTER_TEMPLATE_ID), eq(onboardingTemplateTask.title, "Emergency contact")));
    expect(await startOnboarding(hm, sam, STARTER)).toMatchObject({ ok: true, data: { taskCount: 11 } });
    const checks = (await tasksOf(sam, hm)).filter((t) => /background check/i.test(t.title));
    expect(checks.map((t) => [t.title, t.assigneeKind, t.dueDate])).toEqual([
      ["Background check", "hiring_manager", HIRE_START],
      ["Submit your background check form", "new_hire", addDays(HIRE_START, 10)],
    ]);
  });

  it("a role that doesn't work with minors gets no Background check task", async () => {
    const { hm, sam } = await setup();
    await startOnboarding(hm, sam, STARTER);
    expect((await tasksOf(sam, hm)).map((t) => t.title)).not.toContain("Background check");
  });

  it("a template task once marked \"only if ministerial\" is copied like any other", async () => {
    const { hm, sam } = await setup();
    await getDb().update(onboardingTemplateTask).set({ onlyIfMinisterial: true }).where(eq(onboardingTemplateTask.templateId, STARTER_TEMPLATE_ID));
    expect(await startOnboarding(hm, sam, STARTER)).toMatchObject({ ok: true, data: { taskCount: 9, leftOut: 1 } });
    expect((await tasksOf(sam, hm)).map((t) => t.title)).toContain("Send the welcome");
  });

  it("E08-REQ-24: a second start, a retired or unknown template, a candidate who isn't hired and an interviewer are refused", async () => {
    const { hm, ivy, role, sam } = await setup();
    const open = await addCandidateOk(hm, role.id, { name: "Una Open", email: "una@example.org" });
    expect(await startOnboarding(ivy, sam, STARTER)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await startOnboarding(hm, sam, { templateId: "" })).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await startOnboarding(hm, sam, { templateId: "0193c000-0000-7000-8000-00000000dead" })).toMatchObject({ ok: false, error: { fields: { templateId: expect.any(String) } } });
    expect(await startOnboarding(hm, open, STARTER)).toMatchObject({ ok: false, error: { code: "not_hired" } });
    await getDb().update(onboardingTemplate).set({ retiredAt: new Date() }).where(eq(onboardingTemplate.id, STARTER_TEMPLATE_ID));
    expect(await startOnboarding(hm, sam, STARTER)).toMatchObject({ ok: false, error: { fields: { templateId: expect.any(String) } } });
    await getDb().update(onboardingTemplate).set({ retiredAt: null }).where(eq(onboardingTemplate.id, STARTER_TEMPLATE_ID));
    expect(await startOnboarding(hm, sam, STARTER)).toMatchObject({ ok: true });
    expect(await startOnboarding(hm, sam, STARTER)).toMatchObject({ ok: false, error: { code: "onboarding_exists" } });
    expect((await getDb().select().from(onboarding)).length).toBe(1);
  });

  it("E08-REQ-22: the copy never changes when the template does", async () => {
    const { hm, sam } = await setup();
    await startOnboarding(hm, sam, STARTER);
    await getDb().update(onboardingTemplateTask).set({ title: "Changed later", dueDay: 5 }).where(eq(onboardingTemplateTask.templateId, STARTER_TEMPLATE_ID));
    const tasks = await tasksOf(sam, hm);
    expect(tasks.map((t) => t.title)).toContain("Send the welcome");
    expect(tasks.map((t) => t.title)).not.toContain("Changed later");
  });

  it("E08-REQ-54, INV-9: the start is one event with ids and counts, and one history entry", async () => {
    const { hm, sam } = await setup();
    await startOnboarding(hm, sam, STARTER);
    const event = (await auditEvents()).find((e) => e.action === "onboarding.started")!;
    expect(event.details).toEqual({ applicationId: sam, templateId: STARTER_TEMPLATE_ID, taskCount: 9, leftOut: 1 });
    expect(nonIdDetails(event.details as Record<string, unknown>, ENUMS)).toEqual([]);
    expect((await getApplication(hm, sam))!.history.map((h) => h.kind)).toContain("onboarding_started");
  });
});

describe("the checklist (story 8.4)", () => {
  beforeEach(resetDatabase);

  it("E08-REQ-25: add, edit, reassign and skip a task on one person's checklist; a skipped task is kept with who, when and why", async () => {
    const { hm, ivyId, sam } = await setup();
    await startOnboarding(hm, sam, STARTER);
    const added = await addOnboardingTask(hm, sam, { title: "Order the name tag", details: "", assigneeKind: "user", assigneeUserId: ivyId, hireTaskKind: null, dueDate: addDays(HIRE_START, -1) });
    expect(added).toMatchObject({ ok: true });
    const id = added.ok ? added.data.taskId : "";
    expect((await tasksOf(sam, hm)).find((t) => t.id === id)).toMatchObject({ assigneeName: "Ivy Interviewer", state: "open" });
    expect(await editOnboardingTask(hm, id, { title: "Order the name tag now", details: "Pastor size", assigneeKind: "hiring_manager", hireTaskKind: null, dueDate: HIRE_START })).toMatchObject({ ok: true });
    expect((await tasksOf(sam, hm)).find((t) => t.id === id)).toMatchObject({ title: "Order the name tag now", assigneeKind: "hiring_manager", assigneeUserId: null });
    expect(await skipOnboardingTask(hm, id, { reason: "  " })).toMatchObject({ ok: false, error: { fields: { reason: "Enter a reason." } } });
    expect(await skipOnboardingTask(hm, id, { reason: "Not needed" })).toMatchObject({ ok: true });
    const skipped = (await tasksOf(sam, hm)).find((t) => t.id === id)!;
    expect(skipped).toMatchObject({ state: "skipped", skipReason: "Not needed", skippedByName: "Hana Manager" });
    expect(await editOnboardingTask(hm, id, { title: "x", details: "", assigneeKind: "hiring_manager", hireTaskKind: null, dueDate: HIRE_START })).toMatchObject({ ok: false, error: { code: "task_not_open" } });
    expect(await skipOnboardingTask(hm, id, { reason: "again" })).toMatchObject({ ok: false, error: { code: "task_not_open" } });
    const changes = (await auditEvents()).filter((e) => e.action === "onboarding.task.updated").map((e) => (e.details as { change: string }).change);
    expect(changes).toEqual(["added", "reassigned", "skipped"]);
    expect((await getDb().select().from(onboardingTask).where(eq(onboardingTask.id, id))).length).toBe(1);
  });

  it("E08-REQ-25: a task needs a title, a real due date, a staff member for a staff task and a kind for a New hire task", async () => {
    const { hm, sam } = await setup();
    await startOnboarding(hm, sam, STARTER);
    const base = { title: "T", details: "", assigneeKind: "hiring_manager", assigneeUserId: null, hireTaskKind: null, dueDate: HIRE_START };
    expect(await addOnboardingTask(hm, sam, { ...base, title: " " })).toMatchObject({ ok: false, error: { fields: { title: expect.any(String) } } });
    expect(await addOnboardingTask(hm, sam, { ...base, dueDate: "2027-02-30" })).toMatchObject({ ok: false, error: { fields: { dueDate: expect.any(String) } } });
    expect(await addOnboardingTask(hm, sam, { ...base, assigneeKind: "user" })).toMatchObject({ ok: false, error: { fields: { assigneeUserId: expect.any(String) } } });
    expect(await addOnboardingTask(hm, sam, { ...base, assigneeKind: "new_hire" })).toMatchObject({ ok: false, error: { fields: { hireTaskKind: expect.any(String) } } });
    expect(await addOnboardingTask(hm, sam, { ...base, assigneeKind: "user", assigneeUserId: "0193c000-0000-7000-8000-00000000dead" })).toMatchObject({ ok: false, error: { fields: { assigneeUserId: expect.any(String) } } });
  });

  it("E08-REQ-26, 27: who can tick: the assignee or a manager; a New hire task needs a manager and a note", async () => {
    const { hm, ivy, ivyId, sam } = await setup();
    await startOnboarding(hm, sam, STARTER);
    const mine = await addOnboardingTask(hm, sam, { title: "Ivy's task", details: "", assigneeKind: "user", assigneeUserId: ivyId, hireTaskKind: null, dueDate: HIRE_START });
    const mineId = mine.ok ? mine.data.taskId : "";
    const tasks = await tasksOf(sam, hm);
    const managerTask = tasks.find((t) => t.assigneeKind === "hiring_manager")!;
    const hireTask = tasks.find((t) => t.assigneeKind === "new_hire")!;
    expect(await completeOnboardingTask(ivy, managerTask.id, {})).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await completeOnboardingTask(ivy, mineId, {})).toMatchObject({ ok: true });
    expect((await tasksOf(sam, hm)).find((t) => t.id === mineId)).toMatchObject({ state: "done", doneByName: "Ivy Interviewer" });
    expect(await completeOnboardingTask(hm, mineId, {})).toMatchObject({ ok: false, error: { code: "task_not_open" } });
    expect(await completeOnboardingTask(hm, managerTask.id, {})).toMatchObject({ ok: true });
    expect(await completeOnboardingTask(hm, hireTask.id, {})).toMatchObject({ ok: false, error: { fields: { note: expect.any(String) } } });
    expect(await completeOnboardingTask(ivy, hireTask.id, { note: "done on paper" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await completeOnboardingTask(hm, hireTask.id, { note: "done on paper" })).toMatchObject({ ok: true });
    expect((await tasksOf(sam, hm)).find((t) => t.id === hireTask.id)).toMatchObject({ state: "done", doneNote: "done on paper" });
  });

  it("E08-REQ-28, 29 (OKR-4): Ready when every task due on or before the start date is Done or Skipped; later tasks don't count; skipped ones leave the count", async () => {
    const { hm, sam } = await setup();
    await startOnboarding(hm, sam, STARTER);
    let view = (await getOnboarding(hm, sam))!;
    expect(view.readiness).toMatchObject({ total: 9, done: 0, ready: false });
    const dueByStart = view.tasks.filter((t) => t.dueDate <= HIRE_START);
    expect(dueByStart.length).toBe(6);
    for (const [i, t] of dueByStart.entries()) {
      const r = i === 0 ? await skipOnboardingTask(hm, t.id, { reason: "Not needed" }) : await completeOnboardingTask(hm, t.id, t.assigneeKind === "new_hire" ? { note: "done on paper" } : {});
      expect(r.ok, JSON.stringify(r)).toBe(true);
      view = (await getOnboarding(hm, sam))!;
      expect(view.readiness.ready).toBe(i === dueByStart.length - 1);
    }
    // The 30-day check-in is still open and due after the start date: Ready stays; skipped tasks leave "N of M".
    expect(view.readiness).toMatchObject({ total: 8, done: 5, ready: true });
    expect(view.tasks.find((t) => t.title === "30-day check-in")!.state).toBe("open");
  });

  it("E08-REQ-28: an open task past its due date is overdue", async () => {
    const { hm, sam } = await setup();
    await startOnboarding(hm, sam, STARTER);
    await getDb().update(onboardingTask).set({ dueDate: addDays(HIRE_START, -40) }).where(eq(onboardingTask.title, "Send the welcome"));
    const view = (await getOnboarding(hm, sam))!;
    expect(view.tasks.find((t) => t.title === "Send the welcome")!.overdue).toBe(true);
    expect(view.tasks.find((t) => t.title === "30-day check-in")!.overdue).toBe(false);
  });

  it("E08-REQ-07 (story 8.1): moving the start date moves Open tasks by the same days, not Done ones", async () => {
    const { hm, sam } = await setup();
    await startOnboarding(hm, sam, STARTER);
    const before = await tasksOf(sam, hm);
    const first = before[0];
    await completeOnboardingTask(hm, first.id, {});
    expect(await changeStartDate(hm, sam, { startDate: addDays(HIRE_START, 7), reason: "Later" })).toMatchObject({ ok: true });
    const after = await tasksOf(sam, hm);
    expect(after.find((t) => t.id === first.id)!.dueDate).toBe(first.dueDate);
    const other = before.find((t) => t.id !== first.id)!;
    expect(after.find((t) => t.id === other.id)!.dueDate).toBe(addDays(other.dueDate, 7));
  });

  it("E08-REQ-30: cancel needs a reason, keeps the tasks and ends the checklist's changes; once only", async () => {
    const { hm, sam } = await setup();
    await startOnboarding(hm, sam, STARTER);
    const tasks = await tasksOf(sam, hm);
    expect(await cancelOnboarding(hm, sam, { reason: " " })).toMatchObject({ ok: false, error: { fields: { reason: "Enter a reason." } } });
    expect(await cancelOnboarding(hm, sam, { reason: "Took another job" })).toMatchObject({ ok: true });
    const view = (await getOnboarding(hm, sam))!;
    expect(view).toMatchObject({ status: "cancelled", cancel: { reason: "Took another job", byName: "Hana Manager" } });
    expect(view.tasks.length).toBe(tasks.length);
    expect(await cancelOnboarding(hm, sam, { reason: "again" })).toMatchObject({ ok: false, error: { code: "onboarding_not_active" } });
    expect(await completeOnboardingTask(hm, tasks[0].id, {})).toMatchObject({ ok: false, error: { code: "onboarding_not_active" } });
    expect(await startOnboarding(hm, sam, STARTER)).toMatchObject({ ok: false, error: { code: "onboarding_exists" } });
    expect((await auditEvents()).find((e) => e.action === "onboarding.cancelled")!.details).toEqual({ applicationId: sam, onboardingId: view.onboardingId });
  });

  it("E08-REQ-31: an interviewer reads the section but has no templates or staff list, and can't change it", async () => {
    const { hm, ivy, sam } = await setup();
    const before = (await getOnboarding(ivy, sam))!;
    expect(before).toMatchObject({ status: "not_started", templates: [], staff: [] });
    expect((await getOnboarding(hm, sam))!.templates.map((t) => t.id)).toContain(STARTER_TEMPLATE_ID);
    await startOnboarding(hm, sam, STARTER);
    expect((await getOnboarding(ivy, sam))!.tasks.length).toBe(9);
    expect(await addOnboardingTask(ivy, sam, { title: "x", details: "", assigneeKind: "hiring_manager", hireTaskKind: null, dueDate: HIRE_START })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await cancelOnboarding(ivy, sam, { reason: "x" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });

  it("E08-REQ-55, 56: archived offers no action; a legal hold and a Filled role don't block one", async () => {
    const { hm, role, sam } = await setup();
    const other = await addCandidateOk(hm, role.id, { name: "Hal Hired", email: "hal@example.org" });
    await recordHire(hm, other, { reason: "Vote", startDate: HIRE_START });
    const personId = (await getApplication(hm, other))!.person.id;
    expect(await placeLegalHold(hm, { scope: "person", targetId: personId, reason: "Dispute" })).toMatchObject({ ok: true });
    expect(await changeRoleStatus(hm, role.id, { to: "filled", attachmentCount: 0 })).toMatchObject({ ok: true });
    expect(await startOnboarding(hm, other, STARTER)).toMatchObject({ ok: true });
    await archiveCandidate(hm, sam);
    expect(await startOnboarding(hm, sam, STARTER)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await getOnboarding(hm, sam))!.status).toBe("not_started");
  });

  it("AD-E8-5: Delete permanently removes the onboarding and its tasks with the application", async () => {
    const { hm, sam } = await setup();
    const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    await startOnboarding(hm, sam, STARTER);
    expect((await getDb().select().from(onboardingTask)).length).toBe(9);
    expect(await deleteCandidate(admin, sam, { confirmName: "Sam Rivera" })).toMatchObject({ ok: true });
    expect((await getDb().select().from(onboardingTask)).length).toBe(0);
    expect((await getDb().select().from(onboarding)).length).toBe(0);
  });

  it("AD-E8-3: removing a template task after it was copied leaves the copy; an empty template is refused", async () => {
    const { hm, sam } = await setup();
    await startOnboarding(hm, sam, STARTER);
    await getDb().delete(onboardingTemplateTask).where(eq(onboardingTemplateTask.templateId, STARTER_TEMPLATE_ID));
    expect((await tasksOf(sam, hm)).length).toBe(9);
    const other = await addCandidateOk(hm, (await getDb().select().from(onboarding).limit(1)).length ? (await getApplication(hm, sam))!.role.id : "", { name: "Una Open", email: "una@example.org" });
    await recordHire(hm, other, { reason: "Vote", startDate: HIRE_START });
    expect(await startOnboarding(hm, other, STARTER)).toMatchObject({ ok: false, error: { fields: { templateId: expect.any(String) } } });
  });
});
