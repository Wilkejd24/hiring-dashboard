import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it } from "vitest";
import { AccessRefusedError, type UserActor } from "@/src/access";
import { archiveCandidate } from "@/src/access/candidates";
import { recordHire } from "@/src/access/moves";
import { getWelcomeTasks } from "@/src/access/new-hire-tasks";
import { addOnboardingTask, cancelOnboarding, completeOnboardingTask, startOnboarding } from "@/src/access/onboarding";
import { getNewHire, listNewHires } from "@/src/access/onboarding-staff";
import { saveRoleTeam } from "@/src/access/role-team";
import { getToday } from "@/src/access/today";
import { churchDate } from "@/src/core/church-date";
import { issueLinkTx } from "@/src/hiring/applicant-links";
import { dayWords, dueChip, isFinished, phaseOf } from "@/src/hiring/onboarding-model";
import { STARTER_TEMPLATE_ID } from "@/src/hiring/onboarding-template-model";
import { interview, interviewInterviewer, onboarding, onboardingTask } from "@/src/hiring/schema";
import { addDays } from "@/src/hiring/start-date";
import { getDb } from "@/src/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

/** Story 20.2, Onboarding for staff: the list, the person page and who sees what. Synthetic people only. */

let admin: UserActor, hm: UserActor, ivy: UserActor, sami: UserActor;
let roleId: string;

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "a@example.org", name: "Ada Admin", appRole: "admin" }));
  hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager" }));
  ivy = actorFor(await addUser({ email: "ivy@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
  sami = actorFor(await addUser({ email: "staff@example.org", name: "Sami Staff", appRole: "staff" }));
  roleId = (await openRole(admin, "Office Manager")).id;
});

async function hire(name: string, startDate = HIRE_START, role = roleId) {
  const id = await addCandidateOk(admin, role, { name, email: `${name.split(" ")[0].toLowerCase()}@example.org` });
  const done = await recordHire(admin, id, { reason: "Vote", startDate });
  if (!done.ok) throw new Error(done.error.message);
  return id;
}
/** A start date the Hired step would refuse (long past), set as time would have. */
const moveStart = (applicationId: string, startDate: string) => getDb().update(onboarding).set({ startDate }).where(eq(onboarding.applicationId, applicationId));
const sent = (applicationId: string) => getDb().update(onboarding).set({ welcomeSentAt: new Date() }).where(eq(onboarding.applicationId, applicationId));
const task = async (applicationId: string, title: string, dueDate: string, assigneeUserId?: string) => {
  const added = await addOnboardingTask(admin, applicationId, {
    title,
    dueDate,
    assigneeKind: assigneeUserId ? "user" : "hiring_manager",
    ...(assigneeUserId ? { assigneeUserId } : {}),
  });
  if (!added.ok) throw new Error(added.error.message);
  return added.data.taskId;
};
const start = async (applicationId: string) => {
  const done = await startOnboarding(admin, applicationId, { templateId: STARTER_TEMPLATE_ID });
  if (!done.ok) throw new Error(done.error.message);
  await getDb().delete(onboardingTask);
};
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

describe("phases and words", () => {
  it("works the phase out from the due date against the start date", () => {
    const start = "2027-01-18";
    expect(["2027-01-17", "2027-01-18", "2027-01-19", "2027-01-25", "2027-01-26", "2027-04-18"].map((d) => phaseOf(d, start))).toEqual([
      "before",
      "first_day",
      "first_week",
      "first_week",
      "first_90",
      "first_90",
    ]);
    // Across the March clock change, in calendar days.
    expect(phaseOf("2027-03-20", "2027-03-13")).toBe("first_week");
    expect(phaseOf("2027-03-21", "2027-03-13")).toBe("first_90");
  });

  it("is Finished more than 90 days past the start, or with everything done after the start date", () => {
    expect(isFinished("2027-01-01", ["open"], "2027-04-01")).toBe(false); // 90 days
    expect(isFinished("2027-01-01", ["open"], "2027-04-02")).toBe(true); // 91
    expect(isFinished("2027-01-01", ["done", "skipped"], "2027-01-02")).toBe(true);
    expect(isFinished("2027-01-01", ["done"], "2027-01-01")).toBe(false); // the start date itself
    expect(isFinished("2027-01-01", [], "2027-01-02")).toBe(false); // nothing started
  });

  it("says when a task is due", () => {
    const today = "2027-01-12";
    expect(["2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-18", "2027-01-19", "2027-01-04"].map((d) => dayWords(d, today))).toEqual([
      "yesterday",
      "today",
      "tomorrow",
      "Thursday",
      "Monday",
      "January 19",
      "January 4",
    ]);
    expect(dueChip({ state: "open", dueDate: "2027-01-11" }, today)).toEqual({ text: "Late", late: true });
    expect(dueChip({ state: "open", dueDate: "2027-01-14" }, today)).toEqual({ text: "2 days", late: false });
    expect(dueChip({ state: "open", dueDate: "2027-01-20" }, today)).toBeNull();
    expect(dueChip({ state: "done", dueDate: "2027-01-11" }, today)).toBeNull();
  });
});

describe("the New hires list", () => {
  it("lists hires soonest start first, with counts, what is late and one next step", async () => {
    const today = churchDate(new Date());
    const later = await hire("Lee Later", addDays(today, 30));
    const soon = await hire("Sol Soon", addDays(today, 3));
    const started = await hire("Stef Started", addDays(today, -10));
    await start(soon);
    await start(started);
    await sent(started);
    await task(soon, "Order a badge", addDays(today, 1));
    await task(started, "Set up email", addDays(today, -2));
    await task(started, "Lunch", addDays(today, 5));
    const data = await listNewHires(hm);
    expect(names(data.current)).toEqual(["Stef Started", "Sol Soon", "Lee Later"]);
    expect(data.current[0]).toMatchObject({ applicationId: started, roleTitle: "Office Manager", done: 0, total: 2, late: ["Set up email"], next: { kind: "task", title: "Set up email" } });
    expect(data.current[1]).toMatchObject({ late: [], next: { kind: "welcome" } });
    expect(data.current[2]).toMatchObject({ applicationId: later, total: 0, next: { kind: "start" } });
    // The Home tile reads this same result.
    expect(data.late).toBe(data.current.reduce((n, r) => n + r.late.length, 0));
    expect(data.late).toBe(1);
    expect((await auditEvents()).some((e) => e.action === "onboarding.list_viewed" && e.actorUserId === hm.userId)).toBe(true);
  });

  it("counts late by the church's day, not UTC's", async () => {
    const id = await hire("Sol Soon", "2027-01-18");
    await start(id);
    await task(id, "Badge", "2027-01-11");
    // 05:30 UTC on the 12th is still the evening of the 11th in church time.
    expect((await listNewHires(hm, new Date("2027-01-12T05:30:00Z"))).late).toBe(0);
    expect((await listNewHires(hm, new Date("2027-01-12T18:00:00Z"))).late).toBe(1);
  });

  it("moves people to Finished and leaves their late tasks out of the count", async () => {
    const today = churchDate(new Date());
    const old = await hire("Ollie Old", today);
    const complete = await hire("Cam Complete", today);
    await hire("Nia New", addDays(today, 5));
    for (const id of [old, complete]) await start(id);
    await task(old, "Never done", today);
    const only = await task(complete, "Only task", today);
    expect(await completeOnboardingTask(admin, only, {})).toMatchObject({ ok: true });
    await moveStart(old, addDays(today, -91));
    await getDb().update(onboardingTask).set({ dueDate: addDays(today, -91) }).where(eq(onboardingTask.title, "Never done"));
    await moveStart(complete, addDays(today, -1));
    const data = await listNewHires(hm);
    expect(names(data.current)).toEqual(["Nia New"]);
    expect(names(data.finished)).toEqual(["Cam Complete", "Ollie Old"]);
    expect(data.finished.map((r) => r.next.kind)).toEqual(["none", "none"]);
    expect(data.late).toBe(0);
  });

  it("leaves out cancelled and archived people, and answers for an archived one read-only", async () => {
    const gone = await hire("Cass Cancelled");
    const hidden = await hire("Ari Archived");
    await hire("Kit Kept");
    await start(gone);
    expect(await cancelOnboarding(admin, gone, { reason: "Changed their mind" })).toMatchObject({ ok: true });
    expect(await archiveCandidate(admin, hidden)).toMatchObject({ ok: true });
    expect(names((await listNewHires(hm)).current)).toEqual(["Kit Kept"]);
    expect(await getNewHire(hm, hidden)).toMatchObject({ archived: true, view: { templates: [], staff: [] } });
    expect(await getNewHire(hm, gone)).toMatchObject({ view: { status: "cancelled" } });
  });

  it("refuses Staff the list and any page, the same for a hire who does not exist", async () => {
    const id = await hire("Sol Soon");
    await expect(listNewHires(sami)).rejects.toBeInstanceOf(AccessRefusedError);
    for (const target of [id, uuidv7()]) await expect(getNewHire(sami, target)).rejects.toMatchObject({ message: "You do not have permission to do that." });
    await expect(listNewHires(null)).rejects.toBeInstanceOf(AccessRefusedError);
  });

  it("lets an interviewer read, and tick only their own task", async () => {
    const id = await hire("Sol Soon");
    await start(id);
    const theirs = await task(id, "Show the building", HIRE_START, ivy.userId);
    const notTheirs = await task(id, "Keys", HIRE_START);
    expect(names((await listNewHires(ivy)).current)).toEqual(["Sol Soon"]);
    expect(await getNewHire(ivy, id)).toMatchObject({ name: "Sol Soon", invitedOnly: false, view: { templates: [], staff: [], contacts: [] } });
    expect(await completeOnboardingTask(ivy, notTheirs, {})).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await completeOnboardingTask(ivy, theirs, {})).toMatchObject({ ok: true });
  });

  it("applies the limited-role rule to the list, the counts, the page and Needs you", async () => {
    const lead = actorFor(await addUser({ email: "l@example.org", name: "Lee Lead" }));
    const quiet = (await openRole(admin, "Quiet Role")).id;
    const hidden = await hire("Quin Hidden", HIRE_START, quiet);
    await hire("Ona Open");
    await start(hidden);
    await task(hidden, "Late one", churchDate(new Date()));
    await getDb().update(onboardingTask).set({ dueDate: addDays(churchDate(new Date()), -1) });
    expect(await saveRoleTeam(admin, quiet, { leadId: lead.userId, memberIds: [], limited: true })).toMatchObject({ ok: true });

    for (const outsider of [hm, ivy]) {
      const data = await listNewHires(outsider);
      expect(names(data.current)).toEqual(["Ona Open"]);
      expect(data.late).toBe(0);
      await expect(getNewHire(outsider, hidden)).rejects.toMatchObject({ rule: "limited_role" });
    }
    expect(await getNewHire(hm, uuidv7())).toBeNull();
    for (const inside of [lead, admin]) {
      const data = await listNewHires(inside);
      expect(names(data.current)).toContain("Quin Hidden");
      expect(data.late).toBe(1);
    }

    // Invited to interview them: reads that one hire, as on the profile, and changes nothing.
    const interviewId = uuidv7();
    await getDb().insert(interview).values({
      id: interviewId,
      applicationId: hidden,
      title: "Interview",
      status: "scheduled",
      startsAt: new Date(Date.now() + 86_400_000),
      lengthMinutes: 30,
      placeKind: "phone",
      place: "Office phone",
      via: "ics",
      scheduledBy: lead.userId,
    });
    await getDb().insert(interviewInterviewer).values({ interviewId, userId: hm.userId });
    expect(names((await listNewHires(hm)).current)).toContain("Quin Hidden");
    expect(await getNewHire(hm, hidden)).toMatchObject({ invitedOnly: true, view: { templates: [], staff: [], contacts: [] } });
  });

  it("says when the hire opened their page, from what their page already records", async () => {
    const id = await hire("Sol Soon");
    await start(id);
    expect(await getNewHire(hm, id)).toMatchObject({ openedPageAt: null });
    await sent(id);
    const { token } = (await getDb().transaction((tx) => issueLinkTx(tx, id)))!;
    expect((await getWelcomeTasks(token, { ip: null })).state).toBe("ok");
    expect((await getNewHire(hm, id))!.openedPageAt).toBeInstanceOf(Date);
  });

  it("sends Needs you to the person page", async () => {
    const id = await hire("Sol Soon");
    await start(id);
    await task(id, "Mine", churchDate(new Date()), admin.userId);
    const today = await getToday(admin);
    expect(JSON.stringify(today)).toContain(`/onboarding/${id}`);
  });
});
