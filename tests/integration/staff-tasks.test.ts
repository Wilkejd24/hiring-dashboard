// Story 20.3: a Staff person owns an onboarding task, sees it and finishes it, and learns nothing else about hiring.
// Every person here is made up.
import { eq, sql } from "drizzle-orm";
import { renderToReadableStream } from "react-dom/server.edge";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveProgress } from "@/data/access/getting-started";
import { isAccessRefused, type UserActor } from "@/data/access";
import { recordHire } from "@/data/access/moves";
import { completeMyTask, listMyTasks, MY_TASK_GONE } from "@/data/access/my-tasks";
import {
  addOnboardingTask,
  cancelOnboarding,
  completeOnboardingTask,
  editOnboardingTask,
  skipOnboardingTask,
  startOnboarding,
} from "@/data/access/onboarding";
import { getOnboarding } from "@/data/access/onboarding-reads";
import { getNewHire } from "@/data/access/onboarding-staff";
import { saveRoleTeam } from "@/data/access/role-team";
import { updateUser } from "@/data/access/users";
import Home from "@/app/(staff)/(home)/page";
import MyTasksPage from "@/app/(staff)/my-tasks/page";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { onboardingTask, role } from "@/data/hiring/schema";
import { addDays } from "@/data/hiring/start-date";
import { churchDate } from "@/data/core/church-date";
import { getDb } from "@/data/platform/db";
import { HIRE_START } from "./onboarding-helpers";
import { accessFor, actorFor, addCandidateOk, addUser, auditEvents, openRole, ownerDb, resetDatabase, signIn } from "./helpers";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const today = churchDate(new Date());
/** What the owner must never be told. */
const SECRETS = ["jordan.ellis@example.com", "555-0147", "Secret other task", "Olive Manager", "Morgan Reed", "Private task note"];

let admin: UserActor, hm: UserActor, sam: UserActor, morgan: UserActor, interviewer: UserActor;
let roleId: string, applicationId: string;

const task = (title: string, assignee: UserActor, dueDate: string, details = "") => ({ title, details, assigneeKind: "user", assigneeUserId: assignee.userId, dueDate });

async function add(title: string, assignee: UserActor, dueDate: string, details = ""): Promise<string> {
  const added = await addOnboardingTask(hm, applicationId, task(title, assignee, dueDate, details));
  if (!added.ok) throw new Error(added.error.message);
  return added.data.taskId;
}

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  hm = actorFor(await addUser({ email: "hm@example.org", name: "Olive Manager" }));
  sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  morgan = actorFor(await addUser({ email: "morgan@example.org", name: "Morgan Reed", appRole: "staff" }));
  interviewer = actorFor(await addUser({ email: "ivy@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
  roleId = (await openRole(admin, "Worship Director")).id;
  applicationId = await addCandidateOk(admin, roleId, { name: "Jordan Ellis", email: "jordan.ellis@example.com", phone: "214-555-0147" });
  const hired = await recordHire(admin, applicationId, { reason: "Vote", startDate: HIRE_START });
  if (!hired.ok) throw new Error(hired.error.message);
  const started = await startOnboarding(hm, applicationId, { templateId: STARTER_TEMPLATE_ID });
  if (!started.ok) throw new Error(started.error.message);
});

const events = async (who: UserActor) => (await auditEvents()).filter((e) => e.actorUserId === who.userId && !e.action.startsWith("sign_in"));
const stateOf = async (id: string) => (await getDb().select().from(onboardingTask).where(eq(onboardingTask.id, id)))[0]!.state;

async function html(who: UserActor, page: () => Promise<React.ReactNode>): Promise<string> {
  request.cookie = await signIn(who.email);
  const stream = await renderToReadableStream(await page());
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
}

describe("giving a task", () => {
  it("offers Staff, marked, and nobody deactivated", async () => {
    await ownerDb().execute(sql`update "user" set active = false where id = ${morgan.userId}`);
    const view = (await getOnboarding(hm, applicationId))!;
    expect(view.staff).toContainEqual({ id: sam.userId, name: "Sam Staff", isStaff: true });
    expect(view.staff).toContainEqual({ id: hm.userId, name: "Olive Manager", isStaff: false });
    expect(view.staff.map((s) => s.id)).not.toContain(morgan.userId);
    expect(await addOnboardingTask(hm, applicationId, task("Keys", morgan, HIRE_START))).toMatchObject({ ok: false });
  });

  it("keeps the tasks of someone whose level changes to Staff", async () => {
    const id = await add("Set up email", interviewer, HIRE_START);
    expect(await updateUser(admin, interviewer.userId, { name: interviewer.name, access: accessFor("staff") })).toMatchObject({ ok: true });
    const now = actorFor({ id: interviewer.userId, name: interviewer.name, email: interviewer.email, appRole: "staff" });
    expect((await listMyTasks(now)).open.map((t) => t.id)).toEqual([id]);
    expect(await completeMyTask(now, id)).toMatchObject({ ok: true });
  });
});

describe("what the owner is told", () => {
  it("returns exactly these fields, records ids only, and nothing else of the hire", async () => {
    const id = await add("Prepare desk and keys", sam, HIRE_START, "Desk by the window.");
    await add("Secret other task", morgan, HIRE_START, "Private task note");
    const mine = await listMyTasks(sam);
    expect(mine.open).toEqual([
      { id, title: "Prepare desk and keys", details: "Desk by the window.", dueDate: HIRE_START, doneAt: null, hireName: "Jordan Ellis", roleTitle: "Worship Director", startDate: HIRE_START },
    ]);
    expect(mine.done).toEqual([]);
    const [seen] = await events(sam);
    expect(seen).toMatchObject({ action: "onboarding.my_tasks_viewed", outcome: "allowed", recordType: "onboarding_task", recordId: null, details: { taskIds: [id] } });
  });

  it("records nothing for someone with no task", async () => {
    await saveProgress(sam, "card");
    expect(await listMyTasks(sam)).toEqual({ open: [], done: [], today });
    expect(await events(sam)).toEqual([]);
    const home = await html(sam, Home);
    expect(home).toContain("Nothing needs you right now.");
    expect(home).not.toContain("See all your tasks");
    expect(home).not.toContain("Jordan");
  });

  it("Home shows late first then due this week; later ones are on My tasks; no link into hiring", async () => {
    await add("Soon thing", sam, addDays(today, 3), "Details for soon.");
    await add("Late thing", sam, addDays(today, -2));
    await add("Later thing", sam, addDays(today, 8));
    await add("Secret other task", morgan, today, "Private task note");
    const home = await html(sam, Home);
    expect(home).toContain("Needs you today");
    expect(home.indexOf("Late thing")).toBeLessThan(home.indexOf("Soon thing"));
    expect(home).not.toContain("Later thing");
    // Home draws no details, so they are not sent to the browser either.
    expect(home).not.toContain("Details for soon.");
    expect(home).toContain("for Jordan Ellis, starts ");
    expect(home).toContain("See all your tasks");
    const all = await html(sam, MyTasksPage);
    expect(all).toContain("Later thing");
    expect(all).toContain("Details for soon.");
    expect(all).toContain("Worship Director");
    for (const page of [home, all]) {
      for (const secret of SECRETS) expect(page).not.toContain(secret);
      expect(page).not.toMatch(/href="\/(onboarding|roles|today|applications|search)/);
      expect(page).not.toContain(applicationId);
      expect(page).not.toContain(roleId);
    }
  });

  it("Home says nothing needs them when everything is later, with the way to the list", async () => {
    await saveProgress(sam, "card");
    await add("Later thing", sam, addDays(today, 20));
    const home = await html(sam, Home);
    expect(home).toContain("Nothing needs you right now.");
    expect(home).toContain("See all your tasks");
    expect(home).not.toContain("Jordan");
  });

  it("people who can open Onboarding get no second list on Home", async () => {
    await add("Manager thing", hm, today);
    const home = await html(hm, Home);
    expect(home).not.toContain('data-testid="home-my-tasks"');
    expect((await events(hm)).map((e) => e.action)).not.toContain("onboarding.my_tasks_viewed");
  });

  it("finds a task done in the last 30 days, not an older one", async () => {
    const id = await add("Done thing", sam, today);
    expect(await completeMyTask(sam, id)).toMatchObject({ ok: true });
    expect((await listMyTasks(sam)).done.map((t) => t.id)).toEqual([id]);
    expect((await listMyTasks(sam, new Date(Date.now() + 31 * 86_400_000))).done).toEqual([]);
  });
});

describe("finishing a task", () => {
  it("finishes their own by the usual path and history, with ids only in the log", async () => {
    const id = await add("Keys", sam, today);
    expect(await completeMyTask(sam, id)).toEqual({ ok: true, data: { taskId: id } });
    const [row] = await getDb().select().from(onboardingTask).where(eq(onboardingTask.id, id));
    expect(row).toMatchObject({ state: "done", doneBy: sam.userId, doneNote: null });
    const history = await ownerDb().execute(sql`select count(*)::int as n from application_history where kind = 'onboarding_task_done' and subject_id = ${id}`);
    expect(history.rows[0].n).toBe(1);
    const updated = (await events(sam)).find((e) => e.action === "onboarding.task.updated")!;
    expect(updated).toMatchObject({ outcome: "allowed", recordId: id });
    expect(Object.keys(updated.details as object).sort()).toEqual(["change", "onboardingId", "taskId"]);
    expect(await completeMyTask(sam, id)).toMatchObject({ ok: false, error: { code: "task_not_open" } });
  });

  it("answers another person's task like one that does not exist", async () => {
    const theirs = await add("Secret other task", morgan, today);
    const unknown = "0193e0a0-0000-7000-8000-0000000000a9";
    const answers = [await completeMyTask(sam, theirs), await completeMyTask(sam, unknown), await completeMyTask(sam, "nonsense"), await completeMyTask(sam, applicationId)];
    for (const answer of answers) expect(answer).toEqual({ ok: false, error: { code: "not_found", message: MY_TASK_GONE } });
    expect(await stateOf(theirs)).toBe("open");
    const refused = await events(sam);
    expect(refused.map((e) => [e.outcome, e.recordId])).toEqual([["refused", theirs], ["refused", unknown], ["refused", null], ["refused", applicationId]]);
  });

  it("opens no other door: the hire's page, the section and the managers' actions stay shut", async () => {
    const id = await add("Keys", sam, today);
    for (const read of [() => getOnboarding(sam, applicationId), () => getNewHire(sam, applicationId)]) {
      await read().then(() => expect.unreachable(), (e) => expect(isAccessRefused(e)).toBe(true));
    }
    for (const change of [
      await completeOnboardingTask(sam, id, {}),
      await editOnboardingTask(sam, id, task("Renamed", sam, today)),
      await skipOnboardingTask(sam, id, { reason: "x" }),
      await addOnboardingTask(sam, applicationId, task("Mine", sam, today)),
      await cancelOnboarding(sam, applicationId, { reason: "x" }),
    ]) {
      expect(change).toMatchObject({ ok: false, error: { code: "forbidden" } });
    }
    expect(await stateOf(id)).toBe("open");
  });
});

/** Every way a task stops being theirs: gone from the list, and finishing it is "not found". */
async function expectGone(id: string) {
  expect(await listMyTasks(sam)).toEqual({ open: [], done: [], today });
  expect(await completeMyTask(sam, id)).toEqual({ ok: false, error: { code: "not_found", message: MY_TASK_GONE } });
  expect(await stateOf(id)).not.toBe("done");
  expect(await html(sam, Home)).not.toContain("Jordan");
  expect(await html(sam, MyTasksPage)).not.toContain("Jordan");
}

describe("gone at once", () => {
  it("cancelled", async () => {
    const id = await add("Keys", sam, today);
    expect(await cancelOnboarding(hm, applicationId, { reason: "x" })).toMatchObject({ ok: true });
    await expectGone(id);
  });

  it("archived", async () => {
    const id = await add("Keys", sam, today);
    await ownerDb().execute(sql`update person set archived_at = now(), archived_by = ${hm.userId} where id = (select person_id from application where id = ${applicationId})`);
    await expectGone(id);
  });

  it("no longer hired", async () => {
    const id = await add("Keys", sam, today);
    await ownerDb().execute(sql`update application set outcome = 'withdrew' where id = ${applicationId}`);
    await expectGone(id);
  });

  it("reassigned", async () => {
    const id = await add("Keys", sam, today);
    expect(await editOnboardingTask(hm, id, task("Keys", morgan, today))).toMatchObject({ ok: true });
    await expectGone(id);
  });

  it("skipped", async () => {
    const id = await add("Keys", sam, today);
    expect(await skipOnboardingTask(hm, id, { reason: "Private task note" })).toMatchObject({ ok: true });
    await expectGone(id);
  });

  it("deactivated: an actor built before is told nothing and changes nothing", async () => {
    const id = await add("Keys", sam, today);
    await ownerDb().execute(sql`update "user" set active = false where id = ${sam.userId}`);
    expect(await listMyTasks(sam)).toEqual({ open: [], done: [], today });
    expect(await completeMyTask(sam, id)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await stateOf(id)).toBe("open");
  });

  it("a reassignment that commits while Mark done waits is seen", async () => {
    const id = await add("Keys", sam, today);
    let finishing!: ReturnType<typeof completeMyTask>;
    await ownerDb().transaction(async (tx) => {
      await tx.execute(sql`select id from onboarding where application_id = ${applicationId} for update`);
      await tx.execute(sql`update onboarding_task set assignee_user_id = ${morgan.userId} where id = ${id}`);
      finishing = completeMyTask(sam, id);
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(await finishing).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await stateOf(id)).toBe("open");
  });
});

describe("limited roles", () => {
  beforeEach(async () => {
    await getDb().update(role).set({ limitedToTeam: true }).where(eq(role.id, roleId));
  });

  it("a Staff owner sees name, role and start date, and gets no other access", async () => {
    const added = await addOnboardingTask(admin, applicationId, task("Keys", sam, today));
    if (!added.ok) throw new Error(added.error.message);
    expect((await listMyTasks(sam)).open[0]).toMatchObject({ hireName: "Jordan Ellis", roleTitle: "Worship Director", startDate: HIRE_START });
    await getNewHire(sam, applicationId).then(() => expect.unreachable(), (e) => expect(isAccessRefused(e)).toBe(true));
    expect(await completeMyTask(sam, added.data.taskId)).toMatchObject({ ok: true });
  });

  it("someone who views candidates but not this role gets nothing new from it", async () => {
    const added = await addOnboardingTask(admin, applicationId, task("Keys", interviewer, today));
    if (!added.ok) throw new Error(added.error.message);
    expect((await listMyTasks(interviewer)).open).toEqual([]);
    expect(await completeMyTask(interviewer, added.data.taskId)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await saveRoleTeam(admin, roleId, { leadId: null, memberIds: [interviewer.userId] })).toMatchObject({ ok: true });
    expect((await listMyTasks(interviewer)).open).toHaveLength(1);
  });
});
