import { eq } from "drizzle-orm";
import { createElement } from "react";
import { v7 as uuidv7 } from "uuid";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Welcome } from "@/app/(apply)/my/welcome";
import { GET as firstDayRoute } from "@/app/(apply)/my/first-day/ics/route";
import { APPLICANT_COOKIE, getApplicantPage, getFirstDayIcs, openApplicantLink } from "@/data/access/applicant";
import { recordHire } from "@/data/access/moves";
import { acknowledgeTask, getWelcomeTasks, tickTask } from "@/data/access/new-hire-tasks";
import { addOnboardingTask, cancelOnboarding, editOnboardingTask, saveWelcomeDetails, startOnboarding } from "@/data/access/onboarding"; import { getHirePagePreview, getOnboarding } from "@/data/access/onboarding-reads"; import { sendWelcome } from "@/data/access/onboarding-welcome-send";
import { getGoodToKnow, saveGoodToKnow } from "@/data/access/good-to-know";
import { saveRoleTeam } from "@/data/access/role-team";
import { user } from "@/data/core/schema";
import { countdownLabel, nextTask } from "@/data/hiring/hire-page-model";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { deleteApplicationDataTx } from "@/data/hiring/purge-delete";
import { applicantLink, application, companyFile, onboarding, onboardingTask } from "@/data/hiring/schema";
import { addDays } from "@/data/hiring/start-date";
import { churchDate } from "@/data/core/church-date";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { candidateRecordTx } from "@/data/records/candidate-export";
import { systemSnapshotTx } from "@/data/records/system-export";
import { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, openRole, readEmails, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

/** Story 20.1: the new hire's page. Synthetic people only. */

const LINK = /https?:\/\/\S+\/my\/open\/([A-Za-z0-9_-]{43})/;
const context = { ip: null };
let tasks: AfterResponseTask[] = [];

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const ivy = actorFor(await addUser({ email: "ivy@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
  const morgan = await addUser({ email: "morgan@example.org", name: "Morgan Reed", appRole: "staff" });
  const taylor = await addUser({ email: "taylor@example.org", name: "Taylor Moss", appRole: "staff" });
  const sam = await addUser({ email: "lee@example.org", name: "Pastor Lee", appRole: "staff" });
  const role = await openRole(hm, "Office Manager");
  const id = await addCandidateOk(hm, role.id, { name: "Jordan Ellis", email: "jordan@example.org" });
  const hired = await recordHire(hm, id, { reason: "Vote", startDate: HIRE_START });
  if (!hired.ok) throw new Error(hired.error.message);
  return { hm, ivy, morgan, taylor, lee: sam, role, id };
}

const blank = { arrivalTime: "", place: "", contactUserId: "", bring: "", schedule: [], note: "", noteFromUserId: "", buddyUserId: "", supervisorUserId: "" };

async function welcome(hm: ReturnType<typeof actorFor>, id: string) {
  const sent = await sendWelcome(hm, id);
  if (!sent.ok) throw new Error(sent.error.message);
  for (const t of tasks.splice(0)) await t();
  const token = (await readEmails()).at(-1)!.text.match(LINK)![1];
  expect(await openApplicantLink(token, context)).toBe(true);
  return token;
}

async function hirePage(token: string) {
  const page = await getApplicantPage(token, context);
  if (page.state !== "ok") throw new Error(page.state);
  return page.view.welcome;
}

async function render(token: string, now?: Date) {
  const view = (await hirePage(token))!;
  const own = await getWelcomeTasks(token, context);
  return renderToStaticMarkup(createElement(Welcome, { welcome: view, tasks: own.state === "ok" ? own.tasks : [], now }));
}

const calendar = (token: string) => firstDayRoute(new Request("https://x.test/my/first-day/ics", { headers: { cookie: `${APPLICANT_COOKIE}=${token}` } }));

describe("the countdown and the next task (story 20.1)", () => {
  it("counts church days: days to go, Tomorrow, Today, then nothing", () => {
    const at = (instant: string) => countdownLabel(churchDate(new Date(instant)), "2027-01-18");
    expect(at("2027-01-12T18:00:00Z")).toBe("6 days to go");
    expect(at("2027-01-17T05:59:00Z")).toBe("2 days to go"); // still the 16th in church time
    expect(at("2027-01-17T06:00:00Z")).toBe("Tomorrow");
    expect(at("2027-01-18T05:59:00Z")).toBe("Tomorrow");
    expect(at("2027-01-18T06:00:00Z")).toBe("Today");
    expect(at("2027-01-19T05:59:00Z")).toBe("Today");
    expect(at("2027-01-19T06:00:00Z")).toBeNull();
    // Summer time: church midnight is 05:00 UTC.
    expect(countdownLabel(churchDate(new Date("2027-06-07T05:00:00Z")), "2027-06-07")).toBe("Today");
  });

  it("is the first open task in due order; none when all are done", () => {
    expect(nextTask([{ state: "done", n: 1 }, { state: "open", n: 2 }, { state: "open", n: 3 }])?.n).toBe(2);
    expect(nextTask([{ state: "done" }])).toBeNull();
    expect(nextTask([])).toBeNull();
  });
});

describe("the new hire's page (story 20.1)", () => {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
  });
  afterEach(() => setAfterResponseForTests(null));

  it("with nothing filled in, shows the header alone and no empty section", async () => {
    const { hm, id } = await setup();
    const token = await welcome(hm, id);
    const html = await render(token);
    expect(html).toContain("Welcome, Jordan!");
    expect(html).toContain("14 days to go");
    for (const section of ["welcome-note", "welcome-tasks", "welcome-arrive", "welcome-people", "welcome-know"]) expect(html).not.toContain(`data-testid="${section}"`);
  });

  it("Hired to finished tasks: every starter task of the new hire's can be done, and the page follows along", async () => {
    const { hm, id } = await setup();
    expect((await startOnboarding(hm, id, { templateId: STARTER_TEMPLATE_ID })).ok).toBe(true);
    // Something to read, or the starter handbook task can't be ticked.
    await getDb().update(onboardingTask).set({ details: "Ask at the office for a copy." }).where(eq(onboardingTask.title, "Staff handbook acknowledged"));
    const token = await welcome(hm, id);
    const own = async () => {
      const page = await getWelcomeTasks(token, context);
      if (page.state !== "ok") throw new Error("refused");
      return page.tasks;
    };
    const all = await own();
    expect(all.length).toBeGreaterThan(0);
    expect(await render(token)).toContain(`href="/my/welcome-tasks/${all[0].id}"`);
    for (const task of all) {
      if (task.kind === "acknowledge") expect((await acknowledgeTask(token, task.id, true, context)).status).toBe(200);
      else if (task.kind === "tick") expect((await tickTask(token, task.id, context)).status).toBe(200);
      else expect(["details", "upload"]).toContain(task.kind); // their forms are covered by new-hire-tasks.test.ts
    }
    const html = await render(token);
    const done = (await own()).filter((t) => t.state === "done").length;
    expect(html).toContain(`${done} of ${all.length} done`);
  });

  it("a read-and-sign task with nothing to read can't be ticked, is never next, and is not done", async () => {
    const { hm, id } = await setup();
    await startOnboarding(hm, id, { templateId: STARTER_TEMPLATE_ID });
    const token = await welcome(hm, id);
    const own = async () => {
      const page = await getWelcomeTasks(token, context);
      if (page.state !== "ok") throw new Error("refused");
      return page.tasks;
    };
    const handbook = (await own()).find((t) => t.title === "Staff handbook acknowledged")!;
    expect(handbook.notReady).toBe(true);
    expect(nextTask(await own())?.title).toBe("Emergency contact");
    expect(await render(token)).toContain("Not ready yet");
    const refused = await acknowledgeTask(token, handbook.id, true, context);
    expect(refused).toMatchObject({ status: 409, body: { error: { code: "task_not_ready" } } });

    await getDb().update(onboardingTask).set({ state: "done", doneAt: new Date() }).where(eq(onboardingTask.title, "Emergency contact"));
    const waiting = await render(token);
    expect(waiting).toContain("Nothing to do right now");
    expect(waiting).toContain("1 of 2 done");
    expect(waiting).not.toContain("All done");
    expect(waiting).not.toContain('data-testid="welcome-next-start"');

    // Written instructions are enough.
    await getDb().update(onboardingTask).set({ details: "Ask at the office for a copy." }).where(eq(onboardingTask.id, handbook.id));
    expect((await own()).find((t) => t.id === handbook.id)!.notReady).toBe(false);
    expect((await acknowledgeTask(token, handbook.id, true, context)).status).toBe(200);
    expect(await render(token)).toContain("All done");
  });

  it("staff attach a file to a task already on a hire's list; a removed copy counts as no file", async () => {
    const { hm, ivy, id } = await setup();
    await startOnboarding(hm, id, { templateId: STARTER_TEMPLATE_ID });
    const token = await welcome(hm, id);
    const task = async () => (await getOnboarding(hm, id))!.tasks.find((t) => t.title === "Staff handbook acknowledged")!;
    const hireView = async () => {
      const page = await getWelcomeTasks(token, context);
      if (page.state !== "ok") throw new Error("refused");
      return page.tasks.find((t) => t.title === "Staff handbook acknowledged")!;
    };
    const addFile = async () => {
      const fileId = uuidv7();
      await getDb().insert(companyFile).values({ id: fileId, storageKey: `company/${fileId}`, fileName: "Handbook.pdf", mediaType: "application/pdf", byteSize: 17 });
      return fileId;
    };
    const stored = async (fileId: string) => (await getDb().select().from(companyFile).where(eq(companyFile.id, fileId)))[0];
    const { id: taskId, dueDate } = await task();
    const form = { title: "Staff handbook acknowledged", assigneeKind: "new_hire", hireTaskKind: "acknowledge", dueDate };
    const first = await addFile();

    expect(await editOnboardingTask(ivy, taskId, { ...form, companyFileId: first })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await editOnboardingTask(hm, taskId, { ...form, companyFileId: uuidv7() })).toMatchObject({ ok: false, error: { fields: { companyFileId: expect.any(String) } } });
    expect(await editOnboardingTask(hm, taskId, { ...form, companyFileId: first })).toMatchObject({ ok: true });
    expect((await task()).file).toMatchObject({ id: first, fileName: "Handbook.pdf" });
    expect(await hireView()).toMatchObject({ notReady: false, file: { fileName: "Handbook.pdf" } });

    // An edit that says nothing about the file keeps it.
    expect(await editOnboardingTask(hm, taskId, form)).toMatchObject({ ok: true });
    expect((await task()).file?.id).toBe(first);

    await getDb().update(companyFile).set({ removedAt: new Date() }).where(eq(companyFile.id, first));
    expect((await task()).file).toBeNull();
    expect(await hireView()).toMatchObject({ notReady: true, file: null });
    expect((await acknowledgeTask(token, taskId, true, context)).status).toBe(409);
    expect(await editOnboardingTask(hm, taskId, form)).toMatchObject({ ok: true });

    // Replacing or taking off a file lets the old one go.
    const second = await addFile();
    const third = await addFile();
    expect(await editOnboardingTask(hm, taskId, { ...form, companyFileId: second })).toMatchObject({ ok: true });
    expect(await editOnboardingTask(hm, taskId, { ...form, companyFileId: third })).toMatchObject({ ok: true });
    expect((await stored(second)).removedAt).toBeInstanceOf(Date);
    expect(await editOnboardingTask(hm, taskId, { ...form, companyFileId: null })).toMatchObject({ ok: true });
    expect((await stored(third)).removedAt).toBeInstanceOf(Date);
    expect((await task()).file).toBeNull();

    const fourth = await addFile();
    expect(await addOnboardingTask(hm, id, { ...form, title: "Another policy", companyFileId: fourth })).toMatchObject({ ok: true });
    expect((await getOnboarding(hm, id))!.tasks.find((t) => t.title === "Another policy")!.file?.id).toBe(fourth);
  });

  it("shows the note, the people once each and good to know; an inactive person is dropped, with their note", async () => {
    const { hm, morgan, taylor, lee, id } = await setup();
    const details = { ...blank, note: "Glad it's you.", noteFromUserId: lee.id, buddyUserId: morgan.id, supervisorUserId: taylor.id, contactUserId: morgan.id };
    expect(await saveWelcomeDetails(hm, id, details)).toMatchObject({ ok: true });
    expect(await saveGoodToKnow(hm, { items: [{ question: "Where to park", answer: "The east lot." }], updatedAt: null })).toMatchObject({ ok: true });
    const token = await welcome(hm, id);
    expect(await hirePage(token)).toMatchObject({
      note: { text: "Glad it's you.", fromName: "Pastor Lee" },
      people: [
        { name: "Morgan Reed", email: "morgan@example.org", roles: ["contact", "buddy"] },
        { name: "Taylor Moss", email: "taylor@example.org", roles: ["supervisor"] },
      ],
      goodToKnow: [{ question: "Where to park", answer: "The east lot." }],
    });
    // Of staff, only the chosen people's names and emails; the note's author by name only.
    const shown = JSON.stringify(await hirePage(token));
    expect(shown).not.toContain("lee@example.org");
    expect(shown).not.toContain("hm@example.org");
    for (const staff of [morgan, taylor, lee]) expect(shown).not.toContain(staff.id);

    await getDb().update(user).set({ active: false }).where(eq(user.id, morgan.id));
    await getDb().update(user).set({ active: false }).where(eq(user.id, lee.id));
    expect(await hirePage(token)).toMatchObject({ note: null, people: [{ name: "Taylor Moss", roles: ["supervisor"] }] });
    expect(await saveWelcomeDetails(hm, id, details)).toMatchObject({ ok: false, error: { fields: expect.any(Object) } });
  });

  it("keeps the note to its length and asks who it is from", async () => {
    const { hm, lee, id } = await setup();
    expect(await saveWelcomeDetails(hm, id, { ...blank, note: "Hello" })).toMatchObject({ ok: false, error: { fields: { noteFromUserId: expect.any(String) } } });
    expect(await saveWelcomeDetails(hm, id, { ...blank, note: "x".repeat(601), noteFromUserId: lee.id })).toMatchObject({ ok: false, error: { fields: { note: expect.any(String) } } });
    expect(await saveWelcomeDetails(hm, id, { ...blank, note: "x".repeat(600), noteFromUserId: lee.id })).toMatchObject({ ok: true });
  });

  it("gives a calendar file holding the time, place and title only; all day without a time", async () => {
    const { hm, lee, morgan, id } = await setup();
    const token = await welcome(hm, id);
    const day = HIRE_START.replace(/-/g, "");
    const allDay = await calendar(token);
    expect(allDay.status).toBe(200);
    expect(allDay.headers.get("content-type")).toContain("text/calendar");
    expect(await allDay.text()).toContain(`DTSTART;VALUE=DATE:${day}\r\nDTEND;VALUE=DATE:${addDays(HIRE_START, 1).replace(/-/g, "")}`);

    await saveWelcomeDetails(hm, id, {
      ...blank,
      arrivalTime: "08:30",
      place: "East entrance",
      bring: "A photo ID",
      note: "Secret note",
      noteFromUserId: lee.id,
      buddyUserId: morgan.id,
      schedule: [{ time: "09:00", title: "Tour with Morgan" }, { time: "15:00", title: "Done early" }],
    });
    const text = await (await calendar(token)).text();
    expect(text).toContain("SUMMARY:First day at Christ Community Church");
    expect(text).toContain("LOCATION:East entrance");
    expect(text).toMatch(new RegExp(`DTSTART:${day}T1[34]3000Z`));
    expect(text).toMatch(new RegExp(`DTEND:${day}T2[01]0000Z`));
    expect(text).not.toMatch(/ATTENDEE|ORGANIZER|DESCRIPTION|photo|Secret|Morgan|Jordan|@example/i);
    expect((await calendar("x".repeat(43))).status).toBe(403);
    expect((await calendar("")).status).toBe(403);
    expect((await auditEvents()).filter((e) => e.action === "first_day.ics_downloaded" && e.outcome === "allowed")).toHaveLength(1);
  });

  it("a cancelled onboarding shows no welcome page and no calendar file, and no preview", async () => {
    const { hm, id } = await setup();
    await startOnboarding(hm, id, { templateId: STARTER_TEMPLATE_ID });
    const token = await welcome(hm, id);
    expect((await cancelOnboarding(hm, id, { reason: "Withdrew" })).ok).toBe(true);
    expect(await getFirstDayIcs(token, context)).not.toMatchObject({ state: "ok" });
    expect(await getHirePagePreview(hm, id)).toBeNull();
    const page = await getApplicantPage(token, context);
    if (page.state === "ok") expect(page.view.welcome).toBeNull();
  });

  it("See their page: before sending, without the hire's link, and refused without access", async () => {
    const { hm, ivy, morgan, role, id } = await setup();
    await startOnboarding(hm, id, { templateId: STARTER_TEMPLATE_ID });
    const links = async () => (await getDb().select().from(applicantLink).where(eq(applicantLink.applicationId, id))).map((l) => ({ ...l }));
    const before = await links();
    const preview = (await getHirePagePreview(hm, id))!;
    expect(preview).toMatchObject({ roleId: role.id, sent: false, welcome: { firstName: "Jordan" } });
    expect(preview.tasks.length).toBeGreaterThan(0);
    // Every task of the hire's and none of staff's.
    const staffTasks = (await getOnboarding(hm, id))!.tasks.filter((t) => t.assigneeKind !== "new_hire");
    expect(staffTasks.length).toBeGreaterThan(0);
    for (const t of staffTasks) expect(preview.tasks.map((p) => p.id)).not.toContain(t.id);
    const html = renderToStaticMarkup(createElement(Welcome, { welcome: preview.welcome, tasks: preview.tasks, preview: true }));
    expect(html).not.toContain('href="/my/');
    expect(await links()).toEqual(before);
    expect((await auditEvents()).filter((e) => e.action.startsWith("applicant_"))).toEqual([]);
    expect((await getDb().select().from(onboarding).where(eq(onboarding.applicationId, id)))[0].welcomeSentAt).toBeNull();

    await expect(getHirePagePreview(ivy, id)).rejects.toThrow();
    await expect(getHirePagePreview(actorFor(morgan), id)).rejects.toThrow();
    await expect(getHirePagePreview(null, id)).rejects.toThrow();
    // A role limited to its team: a hiring manager outside it sees nothing.
    const other = actorFor(await addUser({ email: "other@example.org", name: "Other Manager", appRole: "hiring_manager" }));
    expect((await saveRoleTeam(hm, role.id, { leadId: hm.userId, memberIds: [], limited: true })).ok).toBe(true);
    await expect(getHirePagePreview(other, id)).rejects.toThrow();
    expect(await getHirePagePreview(hm, id)).not.toBeNull();
  });

  it("Good to know: managers only, six at most, not overwritten, and only a count in the log", async () => {
    const { hm, ivy } = await setup();
    const items = [{ question: "Parking secret", answer: "East lot answer" }];
    await expect(getGoodToKnow(ivy)).rejects.toThrow();
    expect(await saveGoodToKnow(ivy, { items, updatedAt: null })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await saveGoodToKnow(hm, { items: Array.from({ length: 7 }, () => items[0]), updatedAt: null })).toMatchObject({ ok: false });
    expect(await saveGoodToKnow(hm, { items: [{ question: "q".repeat(101), answer: "a" }], updatedAt: null })).toMatchObject({ ok: false, error: { fields: { items: expect.stringContaining("question") } } });
    expect(await saveGoodToKnow(hm, { items: [{ question: "q", answer: "a".repeat(601) }], updatedAt: null })).toMatchObject({ ok: false, error: { fields: { items: expect.stringContaining("answer") } } });
    expect(await saveGoodToKnow(hm, { items, updatedAt: null })).toMatchObject({ ok: true });
    expect(await saveGoodToKnow(hm, { items: [], updatedAt: null })).toMatchObject({ ok: false, error: { code: "good_to_know_changed" } });
    const saved = await getGoodToKnow(hm);
    expect(saved.items).toEqual(items);
    expect(await saveGoodToKnow(hm, { items: [], updatedAt: saved.updatedAt })).toMatchObject({ ok: true });
    const log = JSON.stringify(await auditEvents());
    expect(log).not.toContain("Parking secret");
    expect(log).not.toContain("East lot answer");
  });

  it("the new text is in the exports, never in the log, and goes with the application when purged", async () => {
    const { hm, lee, morgan, taylor, id } = await setup();
    await saveWelcomeDetails(hm, id, { ...blank, note: "Note to export", noteFromUserId: lee.id, buddyUserId: morgan.id, supervisorUserId: taylor.id });
    await saveGoodToKnow(hm, { items: [{ question: "Exported question", answer: "Exported answer" }], updatedAt: null });
    expect(JSON.stringify(await auditEvents())).not.toContain("Note to export");
    const [{ personId }] = await getDb().select({ personId: application.personId }).from(application).where(eq(application.id, id));
    const record = JSON.stringify((await getDb().transaction((tx) => candidateRecordTx(tx, personId, { withOnboarding: true })))!.data);
    for (const text of ["Note to export", "Pastor Lee", "Morgan Reed", "Taylor Moss"]) expect(record).toContain(text);
    expect(JSON.stringify((await getDb().transaction((tx) => systemSnapshotTx(tx))).goodToKnow)).toContain("Exported answer");
    await getDb().transaction((tx) => deleteApplicationDataTx(tx, id));
    expect(await getDb().select().from(onboarding).where(eq(onboarding.applicationId, id))).toEqual([]);
  });
});
