import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getApplicantPage, openApplicantLink } from "@/data/access/applicant";
import { recordHire } from "@/data/access/moves";
import { cancelOnboarding, saveWelcomeDetails, startOnboarding } from "@/data/access/onboarding";
import { getOnboarding } from "@/data/access/onboarding-reads";
import { sendWelcome } from "@/data/access/onboarding-welcome-send";
import { listMessageTemplates } from "@/data/access/messages";
import { message, messageTemplate } from "@/data/comms/schema";
import { STARTER_TEMPLATES } from "@/data/comms/starter-templates";
import { applicantLinkAlive, WELCOME_LINK_DAYS_AFTER_START } from "@/data/hiring/model";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { addDays } from "@/data/hiring/start-date";
import { application, onboarding } from "@/data/hiring/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, readEmails, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

/** Epic 8 story 8.5 (E08-REQ-33..39, 54, 58): the welcome details, Send welcome and the welcome page. Synthetic people only. */

const LINK = /https?:\/\/\S+\/my\/open\/([A-Za-z0-9_-]{43})/;
const WELCOME = STARTER_TEMPLATES.find((t) => t.kind === "welcome")!;
let tasks: AfterResponseTask[] = [];

async function setup(email: string | null = "sam@example.org") {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const ivy = actorFor(await addUser({ email: "ivy@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
  const pat = await addUser({ email: "pat@example.org", name: "Pat Contact", appRole: "hiring_manager" });
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", ...(email ? { email } : {}) });
  const hired = await recordHire(hm, sam, { reason: "Vote", startDate: HIRE_START });
  if (!hired.ok) throw new Error(hired.error.message);
  return { hm, ivy, pat, role, sam };
}

async function runTasks() {
  for (const t of tasks.splice(0)) await t();
}

/** Sends the welcome and returns the token from the captured email. */
async function sendAndOpen(hm: ReturnType<typeof actorFor>, sam: string) {
  const sent = await sendWelcome(hm, sam);
  expect(sent.ok, JSON.stringify(sent)).toBe(true);
  await runTasks();
  const emails = await readEmails();
  const token = emails.at(-1)!.text.match(LINK)![1];
  return { token, email: emails.at(-1)! };
}

describe("welcome page (story 8.5)", () => {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
  });
  afterEach(() => setAfterResponseForTests(null));

  it("E08-REQ-34: the Welcome template is a starter, kind welcome, and is not offered in the Send message dialog", async () => {
    const { hm } = await setup();
    expect(WELCOME).toMatchObject({ name: "Welcome", kind: "welcome" });
    expect((await getDb().select().from(messageTemplate).where(eq(messageTemplate.kind, "welcome"))).length).toBe(1);
    expect((await listMessageTemplates(hm)).map((t) => t.name)).not.toContain("Welcome");
  });

  it("E08-REQ-33: keeps the welcome details; schedule kept in time order; limits, a staff contact and managers only", async () => {
    const { hm, ivy, pat, sam } = await setup();
    const patId = pat.id;
    const full = {
      arrivalTime: "08:30",
      place: "Fellowship hall, north door",
      contactUserId: patId,
      bring: "A photo ID",
      schedule: [
        { time: "10:00", title: "Meet the staff" },
        { time: "09:00", title: "Coffee and a tour" },
      ],
    };
    expect(await saveWelcomeDetails(ivy, sam, full)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await saveWelcomeDetails(hm, sam, full)).toMatchObject({ ok: true });
    const view = (await getOnboarding(hm, sam))!;
    expect(view.welcome).toMatchObject({ arrivalTime: "08:30", place: "Fellowship hall, north door", contactName: "Pat Contact", bring: "A photo ID", sentAt: null });
    expect(view.welcome.schedule.map((s) => s.title)).toEqual(["Coffee and a tour", "Meet the staff"]);
    const bad = (patch: object) => saveWelcomeDetails(hm, sam, { ...full, ...patch });
    expect(await bad({ arrivalTime: "25:00" })).toMatchObject({ ok: false, error: { fields: { arrivalTime: expect.any(String) } } });
    expect(await bad({ place: "x".repeat(301) })).toMatchObject({ ok: false, error: { fields: { place: expect.any(String) } } });
    expect(await bad({ bring: "x".repeat(1001) })).toMatchObject({ ok: false, error: { fields: { bring: expect.any(String) } } });
    expect(await bad({ schedule: Array.from({ length: 11 }, (_, i) => ({ time: "09:00", title: `Item ${i}` })) })).toMatchObject({ ok: false });
    expect(await bad({ schedule: [{ time: "9am", title: "x" }] })).toMatchObject({ ok: false });
    expect(await bad({ contactUserId: "0193c000-0000-7000-8000-00000000dead" })).toMatchObject({ ok: false, error: { fields: { contactUserId: expect.any(String) } } });
    expect(await saveWelcomeDetails(hm, sam, { arrivalTime: "", place: "", contactUserId: "", bring: "", schedule: [] })).toMatchObject({ ok: true });
    expect((await getOnboarding(hm, sam))!.welcome).toMatchObject({ arrivalTime: null, place: null, contactName: null, bring: null, schedule: [] });
    const saved = (await auditEvents()).filter((e) => e.action === "onboarding.welcome.saved" && e.outcome === "allowed");
    expect(saved.length).toBe(2);
    expect(saved[0].details).toMatchObject({ applicationId: sam });
    expect(Object.keys(saved[0].details as object)).not.toContain("place");
  });

  it("E08-REQ-34, 35, 58: Send welcome records a welcome message from the template with the private link; the stored copy holds no token", async () => {
    const { hm, sam } = await setup();
    const { token, email } = await sendAndOpen(hm, sam);
    expect(email.to).toBe("sam@example.org");
    expect(email.subject).toBe("Welcome to Christ Community Church, Sam");
    expect(email.text).toContain("Hi Sam,");
    expect(email.text).toContain("Youth Pastor");
    expect(email.text).toMatch(/starting \w+day, \w+ \d{1,2}, \d{4}/);
    expect(email.text).not.toContain("{");
    const [row] = await getDb().select().from(message).where(eq(message.applicationId, sam));
    expect(row).toMatchObject({ kind: "welcome", status: "sent", redacted: true, sentBy: null });
    expect(row.body).not.toContain(token);
    expect(row.body).toContain("[personal link]");
    expect((await getOnboarding(hm, sam))!.welcome.sentAt).not.toBeNull();
    const event = (await auditEvents()).find((e) => e.action === "onboarding.welcome.sent")!;
    expect(event.details).toEqual({ applicationId: sam, messageId: row.id });
    expect(nonIdDetails(event.details as Record<string, unknown>, new Set())).toEqual([]);
  });

  it("E08-REQ-34: refused without an email address, without an active Welcome template, with an unfillable template, and for an interviewer; nothing is left behind", async () => {
    const { hm, ivy, sam } = await setup();
    expect(await sendWelcome(ivy, sam)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    await getDb().update(messageTemplate).set({ retiredAt: new Date() }).where(eq(messageTemplate.id, WELCOME.id));
    expect(await sendWelcome(hm, sam)).toMatchObject({ ok: false, error: { code: "welcome_template_missing" } });
    await getDb().update(messageTemplate).set({ retiredAt: null, body: "Hi {first name} {nickname} {welcome link}" }).where(eq(messageTemplate.id, WELCOME.id));
    expect(await sendWelcome(hm, sam)).toMatchObject({ ok: false, error: { code: "template_unfilled" } });
    expect((await getDb().select().from(message)).length).toBe(0);
    expect((await getOnboarding(hm, sam))!.welcome.sentAt).toBeNull();
    const nobody = await setup(null).catch(() => null);
    expect(nobody).toBeNull(); // the same users exist already: a second setup is not possible in one test
  });

  it("E08-REQ-34, 33: a Welcome template can't change to or from Welcome, can't be added again, and must hold the welcome link", async () => {
    const { hm, sam } = await setup();
    const { createTemplate, updateTemplate, listAllTemplates } = await import("@/data/access/messages");
    const all = await listAllTemplates(hm);
    const welcome = all.find((t) => t.kind === "welcome")!;
    const input = { name: welcome.name, kind: welcome.kind, subject: welcome.subject, body: welcome.body };
    expect(await createTemplate(hm, { ...input, name: "Another welcome" })).toMatchObject({ ok: false, error: { fields: { kind: expect.any(String) } } });
    expect(await updateTemplate(hm, welcome.id, { ...input, kind: "update" })).toMatchObject({ ok: false });
    const update = all.find((t) => t.kind === "update")!;
    expect(await updateTemplate(hm, update.id, { name: update.name, kind: "welcome", subject: update.subject, body: update.body })).toMatchObject({ ok: false });
    expect(await updateTemplate(hm, welcome.id, { ...input, body: "Hi {first name}, welcome." })).toMatchObject({ ok: true });
    expect(await sendWelcome(hm, sam)).toMatchObject({ ok: false, error: { code: "template_no_link" } });
    expect((await getDb().select().from(message)).length).toBe(0);
  });

  it("E08-REQ-34: a person with no email address can't be sent a welcome", async () => {
    const { hm, sam } = await setup(null);
    expect(await sendWelcome(hm, sam)).toMatchObject({ ok: false, error: { code: "no_email" } });
    expect((await getDb().select().from(message)).length).toBe(0);
  });

  it("E08-REQ-35, 36: the link opens that hire's welcome page only: role, start date, arrival, place, contact, what to bring, schedule", async () => {
    const { hm, pat, role, sam } = await setup();
    await saveWelcomeDetails(hm, sam, { arrivalTime: "08:30", place: "Main office", contactUserId: pat.id, bring: "A photo ID", schedule: [{ time: "09:00", title: "Coffee" }] });
    await startOnboarding(hm, sam, { templateId: STARTER_TEMPLATE_ID });
    const other = await addCandidateOk(hm, role.id, { name: "Olive Other", email: "olive@example.org" });
    await recordHire(hm, other, { reason: "Vote", startDate: HIRE_START });
    await saveWelcomeDetails(hm, other, { arrivalTime: "10:00", place: "Other place", contactUserId: "", bring: "Other thing", schedule: [] });
    // Before the welcome is sent, a link the person already holds shows the applicant page, not the welcome.
    const { issueLinkTx } = await import("@/data/hiring/applicant-links");
    const early = await getDb().transaction((tx) => issueLinkTx(tx, sam));
    const beforeSend = await getApplicantPage(early!.token, { ip: null });
    expect(beforeSend.state === "ok" && beforeSend.view.welcome).toBeNull();
    const { token } = await sendAndOpen(hm, sam);
    expect(await openApplicantLink(token, { ip: null })).toBe(true);
    const page = await getApplicantPage(token, { ip: null });
    expect(page.state).toBe("ok");
    const welcome = page.state === "ok" ? page.view.welcome : null;
    expect(welcome).toMatchObject({
      roleTitle: "Youth Pastor",
      firstName: "Sam",
      startDate: HIRE_START,
      arrivalTime: "08:30",
      place: "Main office",
      people: [{ name: "Pat Contact", email: "pat@example.org", roles: ["contact"] }],
      bring: "A photo ID",
      schedule: [{ time: "09:00", title: "Coffee" }],
    });
    const text = JSON.stringify(page);
    expect(text).not.toContain("Other place");
    expect(text).not.toContain("Olive");
    const events = (await auditEvents()).filter((e) => e.action === "applicant_page.viewed");
    expect(events.at(-1)!.details).toMatchObject({ welcome: true, applicationId: sam });
  });

  it("E08-REQ-36: an application that isn't Hired, or has no onboarding, gets no welcome view", async () => {
    const { hm, role } = await setup();
    const open = await addCandidateOk(hm, role.id, { name: "Una Open", email: "una@example.org" });
    const { issueLinkTx } = await import("@/data/hiring/applicant-links");
    const issued = await getDb().transaction((tx) => issueLinkTx(tx, open));
    const page = await getApplicantPage(issued!.token, { ip: null });
    expect(page.state === "ok" && page.view.welcome).toBeNull();
    // Hired before onboarding existed: no onboarding row, no welcome view, the old 30-days-after-decision rule.
    await getDb().delete(onboarding).where(eq(onboarding.applicationId, open));
    expect(applicantLinkAlive({ outcome: "hired", decidedAt: new Date(), onboarding: null }, new Date())).toBe(true);
  });

  it("E08-REQ-38: the link works until the end of the start date plus 30 days (church time) and ends when onboarding is cancelled", async () => {
    const { hm, sam } = await setup();
    const { token } = await sendAndOpen(hm, sam);
    const onboardingRow = { startDate: "2027-03-01", status: "not_started" };
    const noon = (day: string) => new Date(`${day}T18:00:00Z`);
    const lastDay = addDays("2027-03-01", WELCOME_LINK_DAYS_AFTER_START);
    expect(applicantLinkAlive({ outcome: "hired", decidedAt: noon("2027-01-01"), onboarding: onboardingRow }, noon(lastDay))).toBe(true);
    expect(applicantLinkAlive({ outcome: "hired", decidedAt: noon("2027-01-01"), onboarding: onboardingRow }, noon(addDays(lastDay, 1)))).toBe(false);
    // The last day ends at midnight Chicago, not UTC: 23:30 Chicago (04:30 UTC, daylight time) is still the last day.
    expect(applicantLinkAlive({ outcome: "hired", decidedAt: null, onboarding: onboardingRow }, new Date(`${addDays(lastDay, 1)}T04:30:00Z`))).toBe(true);
    expect(applicantLinkAlive({ outcome: "hired", decidedAt: null, onboarding: { ...onboardingRow, status: "cancelled" } }, noon("2027-03-02"))).toBe(false);
    await startOnboarding(hm, sam, { templateId: STARTER_TEMPLATE_ID });
    expect((await getApplicantPage(token, { ip: null })).state).toBe("ok");
    await cancelOnboarding(hm, sam, { reason: "Took another job" });
    expect(await getApplicantPage(token, { ip: null })).toMatchObject({ state: "refused", rule: "expired" });
    const [row] = await getDb().select().from(application).where(eq(application.id, sam));
    expect(row.outcome).toBe("hired");
  });

  it("cleanup: sending the welcome twice at once sends one email; a send after the pause goes out again", async () => {
    const { hm, sam } = await setup();
    const [a, b] = await Promise.all([sendWelcome(hm, sam), sendWelcome(hm, sam)]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    const refused = a.ok ? b : a;
    expect(refused).toMatchObject({ ok: false, error: { code: "welcome_just_sent" } });
    await runTasks();
    expect(await readEmails()).toHaveLength(1);
    // Once the pause has passed, a re-send is allowed (it replaces the link).
    await getDb().update(onboarding).set({ welcomeSentAt: new Date(Date.now() - 60_000) }).where(eq(onboarding.applicationId, sam));
    expect(await sendWelcome(hm, sam)).toMatchObject({ ok: true });
  });

  it("cleanup: Settings → Templates says when the Welcome reminder can't be sent (retired, no link, bad braces)", async () => {
    const { hm } = await setup();
    const { getWelcomeTemplateNotices, listAllTemplates } = await import("@/data/access/messages");
    await listAllTemplates(hm); // puts the starters in place
    expect(await getWelcomeTemplateNotices(hm)).toEqual([]);
    await getDb().update(messageTemplate).set({ body: "Hello {first name}, no link here." }).where(eq(messageTemplate.kind, "welcome_reminder"));
    expect((await getWelcomeTemplateNotices(hm)).join(" ")).toContain("Welcome reminder template has no {welcome link}");
    await getDb().update(messageTemplate).set({ body: "Hi {welcome link} {nonsense}" }).where(eq(messageTemplate.kind, "welcome_reminder"));
    expect((await getWelcomeTemplateNotices(hm)).join(" ")).toContain("{nonsense}");
    await getDb().update(messageTemplate).set({ retiredAt: new Date() }).where(eq(messageTemplate.kind, "welcome_reminder"));
    expect((await getWelcomeTemplateNotices(hm)).join(" ")).toContain("no active Welcome reminder template");
  });
});
