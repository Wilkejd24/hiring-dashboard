// Story 20.4: check-ins at 30, 60 and 90 days, and "A quick word". Every person is made up.
import { v7 as uuidv7 } from "uuid";
import { eq, sql } from "drizzle-orm";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { renderToReadableStream } from "react-dom/server.edge";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/(staff)/(home)/page";
import { Welcome } from "@/app/(apply)/my/welcome";
import { POST as quickWordRoute } from "@/app/(apply)/my/quick-word/route";
import { AccessRefusedError, type UserActor } from "@/data/access";
import { APPLICANT_COOKIE, getApplicantPage, openApplicantLink, requestLinkAgain } from "@/data/access/applicant";
import { recordHire } from "@/data/access/moves";
import { saveQuickWord } from "@/data/access/new-hire-tasks";
import { addOnboardingTask, cancelOnboarding, startOnboarding } from "@/data/access/onboarding"; import { getHirePagePreview } from "@/data/access/onboarding-reads"; import { sendWelcome } from "@/data/access/onboarding-welcome-send";
import { getNewHire, listNewHires, markAnswerRead } from "@/data/access/onboarding-staff";
import { saveRoleTeam } from "@/data/access/role-team";
import { getToday, setLater } from "@/data/access/today";
import { churchDate } from "@/data/core/church-date";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { deleteApplicationDataTx } from "@/data/hiring/purge-delete";
import { application, onboarding, onboardingAnswer, onboardingTask, onboardingTemplate, onboardingTemplateTask, interview, interviewInterviewer } from "@/data/hiring/schema";
import { addDays } from "@/data/hiring/start-date";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { candidateRecordTx } from "@/data/records/candidate-export";
import { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, openRole, readEmails, resetDatabase, signIn } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

const LINK = /https?:\/\/\S+\/my\/open\/([A-Za-z0-9_-]{43})/;
const context = { ip: null };
let after: AfterResponseTask[] = [];

beforeEach(async () => {
  after = [];
  setAfterResponseForTests((t) => after.push(t));
  await resetDatabase();
  await clearEmails();
});
afterEach(() => setAfterResponseForTests(null));

async function setup() {
  const admin = actorFor(await addUser({ email: "a@example.org", name: "Ada Admin", appRole: "admin" }));
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager" }));
  const ivy = actorFor(await addUser({ email: "ivy@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
  const sami = actorFor(await addUser({ email: "staff@example.org", name: "Sami Staff", appRole: "staff" }));
  const roleId = (await openRole(admin, "Office Manager")).id;
  return { admin, hm, ivy, sami, roleId };
}

/** Hired, started on the starter checklist and welcomed: their token. */
async function hire(admin: UserActor, roleId: string, name: string) {
  const email = `${name.split(" ")[0].toLowerCase()}@example.org`;
  const id = await addCandidateOk(admin, roleId, { name, email });
  expect(await recordHire(admin, id, { reason: "Vote", startDate: HIRE_START })).toMatchObject({ ok: true });
  expect(await startOnboarding(admin, id, { templateId: STARTER_TEMPLATE_ID })).toMatchObject({ ok: true });
  expect(await sendWelcome(admin, id)).toMatchObject({ ok: true });
  for (const t of after.splice(0)) await t();
  const token = (await readEmails()).at(-1)!.text.match(LINK)![1];
  expect(await openApplicantLink(token, context)).toBe(true);
  return { id, token, email };
}

const answers = () => getDb().select().from(onboardingAnswer);
const moveStart = (id: string, startDate: string) => getDb().update(onboarding).set({ startDate }).where(eq(onboarding.applicationId, id));
/** Noon in church time on a day. */
const noon = (day: string) => new Date(`${day}T18:00:00Z`);

async function cardOf(token: string, now?: Date) {
  const page = await getApplicantPage(token, { ...context, now });
  if (page.state !== "ok") throw new Error(page.state);
  return page.view.welcome!.quickWord;
}

async function quickLines(actor: UserActor, now?: Date) {
  return (await getToday(actor, now)).waiting.flatMap((r) => r.lines.filter((l) => l.kind === "quick_word"));
}

describe("migration 0076 and the starter template", () => {
  const data = () => readFileSync(path.resolve(__dirname, "../../db/migrations/0076_check_ins.sql"), "utf8").split("--> statement-breakpoint").at(-1)!;
  const run = () => getDb().execute(sql.raw(data()));
  const tasks = async (templateId = STARTER_TEMPLATE_ID) =>
    (await getDb().select().from(onboardingTemplateTask).where(eq(onboardingTemplateTask.templateId, templateId)))
      .sort((a, b) => a.dueDay - b.dueDay || a.position - b.position);
  const titles = async () => (await tasks()).map((t) => t.title);
  /** The template as migration 0029 left it. */
  const before = () => getDb().delete(onboardingTemplateTask).where(sql`${onboardingTemplateTask.dueDay} in (60, 90)`);

  it("adds both after the 30-day one, with its owner, and only once", async () => {
    await setup();
    await before();
    await run();
    expect((await tasks()).slice(-3).map((t) => [t.title, t.dueDay, t.assigneeKind, t.details])).toEqual([
      ["30-day check-in", 30, "hiring_manager", null],
      ["60-day check-in", 60, "hiring_manager", "Ask what is going well, what is hard, and what they need."],
      ["90-day check-in", 90, "hiring_manager", "Ask what is going well, what is hard, and what they need."],
    ]);
    await run();
    expect(await tasks()).toHaveLength(10);
  });

  it("takes the owner the 30-day one was given", async () => {
    const { sami } = await setup();
    await before();
    await getDb().update(onboardingTemplateTask).set({ assigneeKind: "user", assigneeUserId: sami.userId }).where(eq(onboardingTemplateTask.title, "30-day check-in"));
    await run();
    expect((await tasks()).filter((t) => t.dueDay > 30).map((t) => [t.assigneeKind, t.assigneeUserId])).toEqual([
      ["user", sami.userId],
      ["user", sami.userId],
    ]);
  });

  it("leaves an edited template alone: a title or a day already used, or no 30-day check-in", async () => {
    await setup();
    await before();
    await getDb().update(onboardingTemplateTask).set({ title: "Coffee", dueDay: 60 }).where(eq(onboardingTemplateTask.title, "First-day welcome"));
    await getDb().update(onboardingTemplateTask).set({ title: "90-Day Check-in" }).where(eq(onboardingTemplateTask.title, "Church email account"));
    await run();
    expect(await titles()).not.toContain("60-day check-in");
    expect(await titles()).not.toContain("90-day check-in");

    await resetDatabase();
    await before();
    await getDb().delete(onboardingTemplateTask).where(eq(onboardingTemplateTask.title, "30-day check-in"));
    await run();
    expect(await tasks()).toHaveLength(7);
  });

  it("does nothing with no template at all, and touches no other template or onboarding", async () => {
    const { admin, roleId } = await setup();
    await before();
    const other = "0193c000-0000-7000-8000-00000000abcd";
    await getDb().insert(onboardingTemplate).values({ id: other, name: "Interns" });
    await getDb().insert(onboardingTemplateTask).values({ id: "0193c000-0000-7000-8000-00000000abce", templateId: other, position: 1, title: "30-day check-in", assigneeKind: "hiring_manager", dueDay: 30 });
    await hire(admin, roleId, "Sol Soon");
    const running = (await getDb().select().from(onboardingTask)).length;
    await run();
    expect(await tasks(other)).toHaveLength(1);
    expect(await getDb().select().from(onboardingTask)).toHaveLength(running);

    await resetDatabase();
    await getDb().delete(onboardingTemplateTask);
    await getDb().delete(onboardingTemplate);
    await run();
    expect(await getDb().select().from(onboardingTemplateTask)).toEqual([]);
  });
});

describe("a quick word", () => {
  it("asks about starting before the start date and how it is going from it, by church time", async () => {
    const { admin, roleId } = await setup();
    const { token } = await hire(admin, roleId, "Sol Soon");
    await moveStart((await getDb().select().from(application))[0].id, "2027-01-18");
    // 05:59 UTC on the 18th is still the 17th in church time.
    expect((await cardOf(token, new Date("2027-01-18T05:59:00Z"))).question).toBe("before");
    expect((await cardOf(token, new Date("2027-01-18T06:00:00Z"))).question).toBe("since");

    const early = { ip: null, now: new Date("2027-01-18T05:59:00Z") };
    expect(await saveQuickWord(token, { question: "since", answer: "Too soon" }, early)).toMatchObject({ status: 409 });
    expect(await saveQuickWord(token, { question: "before", answer: "Excited" }, early)).toMatchObject({ status: 200 });
    const later = { ip: null, now: new Date("2027-01-18T06:00:00Z") };
    expect(await saveQuickWord(token, { question: "before", answer: "Late" }, later)).toMatchObject({ status: 409 });
    expect(await saveQuickWord(token, { question: "since", answer: "Good" }, later)).toMatchObject({ status: 200 });
    expect((await answers()).map((a) => [a.question, a.body]).sort()).toEqual([
      ["before", "Excited"],
      ["since", "Good"],
    ]);
  });

  it("keeps one answer a question; a change replaces it; empty and too long are refused; no words are recorded", async () => {
    const { admin, roleId } = await setup();
    const { token, id } = await hire(admin, roleId, "Sol Soon");
    expect(await saveQuickWord(token, { question: "before", answer: "  " }, context)).toMatchObject({ status: 400 });
    expect(await saveQuickWord(token, { question: "before", answer: "x".repeat(501) }, context)).toMatchObject({ status: 400 });
    expect(await answers()).toEqual([]);
    expect(await saveQuickWord(token, { question: "before", answer: "x".repeat(500) }, context)).toMatchObject({ status: 200 });
    expect(await saveQuickWord(token, { question: "before", answer: " Where do I park? " }, context)).toMatchObject({ status: 200 });
    expect((await answers()).map((a) => a.body)).toEqual(["Where do I park?"]);
    expect((await cardOf(token)).answer).toBe("Where do I park?");

    const events = await auditEvents();
    const saved = events.filter((e) => e.action === "new_hire.quick_word_saved");
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatchObject({ recordId: id });
    expect(Object.keys(saved[0].details as object).sort()).toEqual(["actor", "applicationId", "linkId", "onboardingId"]);
    expect(JSON.stringify(events)).not.toContain("park");
    expect((await readEmails()).some((e) => e.text.includes("park"))).toBe(false);
  });

  it("is bound to the link's own application, and the route takes no other", async () => {
    const { admin, roleId } = await setup();
    const one = await hire(admin, roleId, "Sol Soon");
    const two = await hire(admin, roleId, "Ona Other");
    const post = (token: string, body: unknown, origin = "https://x.test") => {
      const text = JSON.stringify(body);
      return quickWordRoute(new Request("https://x.test/my/quick-word", { method: "POST", headers: { cookie: `${APPLICANT_COOKIE}=${token}`, origin, "content-length": String(Buffer.byteLength(text)) }, body: text }));
    };
    expect((await post(one.token, { question: "before", answer: "Mine", applicationId: two.id })).status).toBe(200);
    expect((await cardOf(one.token)).answer).toBe("Mine");
    expect((await cardOf(two.token)).answer).toBeNull();
    expect((await post(one.token, { question: "before", answer: "Elsewhere" }, "https://evil.test")).status).toBe(403);
    expect((await post("nope", { question: "before", answer: "No link" })).status).toBe(403);
    expect(await answers()).toHaveLength(1);
  });

  it("takes no answer once the onboarding is cancelled or finished", async () => {
    const { admin, roleId } = await setup();
    const done = await hire(admin, roleId, "Sol Soon");
    await getDb().update(onboardingTask).set({ state: "done", doneAt: new Date() });
    await moveStart(done.id, addDays(churchDate(new Date()), -1));
    expect((await cardOf(done.token)).open).toBe(false);
    expect(await saveQuickWord(done.token, { question: "since", answer: "Late" }, context)).toMatchObject({ status: 409 });

    const gone = await hire(admin, roleId, "Cass Cancelled");
    expect(await cancelOnboarding(admin, gone.id, { reason: "Changed their mind" })).toMatchObject({ ok: true });
    expect((await saveQuickWord(gone.token, { question: "before", answer: "Hello" }, context)).status).not.toBe(200);
    expect(await answers()).toEqual([]);
  });

  it("shows the card on the hire's page and, unable to send, on the staff preview", async () => {
    const { admin, roleId } = await setup();
    const { token, id } = await hire(admin, roleId, "Sol Soon");
    const page = await getApplicantPage(token, context);
    if (page.state !== "ok") throw new Error(page.state);
    const html = renderToStaticMarkup(createElement(Welcome, { welcome: page.view.welcome!, tasks: [] }));
    expect(html).toContain("How do you feel about starting?");
    expect(html).toContain("Goes to the staff who are helping you start.");
    const preview = (await getHirePagePreview(admin, id))!;
    const shown = renderToStaticMarkup(createElement(Welcome, { welcome: preview.welcome, tasks: preview.tasks, preview: true }));
    expect(shown).toMatch(/<textarea[^>]*disabled/);
    expect(shown).toMatch(/<button[^>]*disabled[^>]*data-testid="quick-word-send"/);
  });
});

describe("who sees an answer", () => {
  it("raises Needs you for whoever runs the onboarding, clears on Mark as read and returns when changed", async () => {
    const { admin, hm, ivy, sami, roleId } = await setup();
    const { token, id } = await hire(admin, roleId, "Sol Soon");
    expect(await quickLines(hm)).toEqual([]);
    await saveQuickWord(token, { question: "before", answer: "Where do I park?" }, context);

    const [line] = await quickLines(hm);
    expect(line).toMatchObject({ sentence: "Sol Soon answered: How do you feel about starting?", detail: "Office Manager", actions: [{ href: `/onboarding/${id}` }] });
    expect(JSON.stringify(await getToday(hm))).not.toContain("park");
    expect(await quickLines(admin)).toHaveLength(1);
    expect(await quickLines(ivy)).toEqual([]);

    const seen = (await getNewHire(hm, id))!.answers!;
    expect(seen).toMatchObject([{ question: "before", body: "Where do I park?", readAt: null }]);
    const mark = { applicationId: id, question: "before", answeredAt: seen[0].answeredAt.toISOString() };
    for (const other of [ivy, sami]) expect(await markAnswerRead(other, mark)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await markAnswerRead(hm, mark)).toMatchObject({ ok: true });
    expect(await quickLines(hm)).toEqual([]);
    expect(await quickLines(admin)).toEqual([]);
    expect((await getNewHire(hm, id))!.answers![0].readAt).not.toBeNull();

    // The same words again stay read; new ones come back, and the old button no longer marks them.
    await saveQuickWord(token, { question: "before", answer: "Where do I park?" }, context);
    expect(await quickLines(hm)).toEqual([]);
    await saveQuickWord(token, { question: "before", answer: "Found it" }, { ip: null, now: new Date(Date.now() + 1000) });
    expect(await quickLines(hm)).toHaveLength(1);
    expect(await markAnswerRead(hm, mark)).toMatchObject({ ok: false, error: { code: "answer_changed" } });
    expect(await quickLines(hm)).toHaveLength(1);

    // "Later" hides the whole row (a due task shares it) until something new happens on it.
    const kinds = (await getToday(hm)).waiting.find((r) => r.key === id)!.lines.map((l) => l.kind);
    expect(await setLater(hm, { subject: "application", id, kinds }, false, new Date(Date.now() + 2000))).toMatchObject({ ok: true });
    expect(await quickLines(hm, new Date(Date.now() + 3000))).toEqual([]);

    expect((await auditEvents()).find((e) => e.action === "onboarding.answer_read" && e.outcome === "allowed")).toMatchObject({ recordId: id });
  });

  it("hides it from those a limited role hides the hire from, and from Staff", async () => {
    const { admin, hm, ivy, sami, roleId } = await setup();
    const { token, id } = await hire(admin, roleId, "Sol Soon");
    await saveQuickWord(token, { question: "before", answer: "Private words" }, context);
    expect(await saveRoleTeam(admin, roleId, { leadId: admin.userId, memberIds: [], limited: true })).toMatchObject({ ok: true });

    for (const outsider of [hm, ivy]) await expect(getNewHire(outsider, id)).rejects.toMatchObject({ rule: "limited_role" });
    expect(await quickLines(hm)).toEqual([]);
    expect(await markAnswerRead(hm, { applicationId: id, question: "before", answeredAt: (await answers())[0].answeredAt.toISOString() })).toMatchObject({ ok: false });
    await expect(getNewHire(sami, id)).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(getToday(sami)).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(listNewHires(sami)).rejects.toBeInstanceOf(AccessRefusedError);
    expect((await answers())[0].readAt).toBeNull();

    // Invited to interview them: opens the page without the answer, so there is no line about it either.
    const interviewId = uuidv7();
    await getDb().insert(interview).values({ id: interviewId, applicationId: id, title: "Interview", status: "scheduled", startsAt: new Date(Date.now() + 86_400_000), lengthMinutes: 30, placeKind: "phone", place: "Office phone", via: "ics", scheduledBy: admin.userId });
    await getDb().insert(interviewInterviewer).values({ interviewId, userId: hm.userId });
    expect(await getNewHire(hm, id)).toMatchObject({ invitedOnly: true, answers: null });
    expect(await quickLines(hm)).toEqual([]);
  });

  it("is in the person's export and goes when they are erased", async () => {
    const { admin, roleId } = await setup();
    const { token, id } = await hire(admin, roleId, "Sol Soon");
    await saveQuickWord(token, { question: "before", answer: "Words to export" }, context);
    const [{ personId }] = await getDb().select({ personId: application.personId }).from(application).where(eq(application.id, id));
    const record = (await getDb().transaction((tx) => candidateRecordTx(tx, personId, { withOnboarding: true })))!.data;
    expect(JSON.stringify(record)).toContain("Words to export");
    await getDb().transaction((tx) => deleteApplicationDataTx(tx, id));
    expect(await answers()).toEqual([]);
  });
});

describe("Home for an interviewer", () => {
  async function home(email: string) {
    request.cookie = await signIn(email);
    const stream = await renderToReadableStream(await Home());
    await stream.allReady;
    return (await new Response(stream).text()).replaceAll("<!-- -->", "");
  }
  const count = (text: string, what: string) => text.split(what).length - 1;

  it("shows their task once, under one heading", async () => {
    const { admin, ivy, roleId } = await setup();
    const { id } = await hire(admin, roleId, "Sol Soon");
    expect(await addOnboardingTask(admin, id, { title: "Show the building", dueDate: churchDate(new Date()), assigneeKind: "user", assigneeUserId: ivy.userId })).toMatchObject({ ok: true });
    const page = await home("ivy@example.org");
    expect(count(page, "Show the building")).toBeGreaterThan(0);
    expect(count(page, 'data-testid="home-my-tasks"')).toBe(1);
    expect(count(page, "Needs you today")).toBe(1);
    expect(count(page, ">Show the building<")).toBe(1);
  });
});

describe("after the first month", () => {
  it("keeps an onboarding with an open 90-day task current to day 90; the hire's own link ends at day 30", async () => {
    const { admin, roleId } = await setup();
    const { id, token, email } = await hire(admin, roleId, "Sol Soon");
    const day = (n: number) => noon(addDays(HIRE_START, n));
    const current = async (n: number) => (await listNewHires(admin, day(n))).current.map((r) => r.applicationId);
    expect(await current(90)).toEqual([id]);
    expect(await current(91)).toEqual([]);

    expect((await getApplicantPage(token, { ip: null, now: day(30) })).state).toBe("ok");
    expect((await getApplicantPage(token, { ip: null, now: day(31) })).state).toBe("refused");
    after.length = 0;
    await clearEmails();
    await requestLinkAgain({ email, honeypot: "", ip: null }, day(31));
    for (const t of after.splice(0)) await t();
    expect(await readEmails()).toEqual([]);
  });
});
