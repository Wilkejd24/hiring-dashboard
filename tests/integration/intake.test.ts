import { APPLY_CONTACT, splitName } from "./apply-contact";
import { asc, eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { POST as applyRoute, GET as applyRouteGet } from "@/app/(apply)/jobs/[roleId]/apply/send/route";
import { archiveCandidate, getApplication } from "@/src/access/candidates";
import { getJob, INTAKE_CONFIRMATION, listJobs } from "@/src/access/public"; import { intakeRefusals } from "@/src/access/public-intake-record"; import { pruneIntakeAttempts } from "@/src/access/intake-attempt-pruning";
import { changeRoleStatus, getRole, updateRolePublic } from "@/src/access/roles";
import { saveSteps } from "@/src/access/steps";
import { documentMediaTypes } from "@/src/core/document-types";
import { document, person } from "@/src/core/schema";
import { applyKeys } from "@/src/hiring/intake-rate-limits"; import { elapsedBucket, elapsedBuckets } from "@/src/hiring/intake";
import { application, applicationHistory, intakeAttempt } from "@/src/hiring/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/src/http/after-response";
import { setHumanCheckForTests, type HumanCheck } from "@/src/platform/captcha";
import { getDb } from "@/src/platform/db";
import * as email from "@/src/platform/email";
import { memoryFileStore, setFileStoreForTests } from "@/src/platform/files";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

const enc = (text: string) => new TextEncoder().encode(text);
const PDF = enc("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");
const DOCX = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...enc("word/document.xml")]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

const SAM = { name: "Samantha Quillfeather", email: "sam.quillfeather@example.org", phone: APPLY_CONTACT.phone };
const RESUME_NAME = "Quillfeather resume.pdf";

const ENUMS = new Set<string>([...documentMediaTypes, ...intakeRefusals, ...elapsedBuckets, "public", "system", "applied", "added", "draft", "open", "on_hold", "publicDescription", "takesApplications", "acknowledgment", "sending"]);

type Part = { name: string; bytes: Uint8Array };

async function post(
  roleId: string,
  parts: { fields?: Record<string, string>; resume?: Part | null; coverLetter?: Part | null },
  headers: Record<string, string> = {},
) {
  const form = new FormData();
  const fields = { ...APPLY_CONTACT, ...splitName(SAM.name), email: SAM.email, phone: SAM.phone, startedAt: String(Date.now() - 7 * 60_000), ...parts.fields };
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  const resume = parts.resume === undefined ? { name: RESUME_NAME, bytes: PDF } : parts.resume;
  if (resume) form.set("resume", new File([resume.bytes as Uint8Array<ArrayBuffer>], resume.name));
  if (parts.coverLetter) form.set("coverLetter", new File([parts.coverLetter.bytes as Uint8Array<ArrayBuffer>], parts.coverLetter.name));
  const encoded = new Request("http://x/", { method: "POST", body: form });
  const body = new Uint8Array(await encoded.arrayBuffer());
  const response = await applyRoute(
    new Request(`${TEST_BASE_URL}/jobs/${roleId}/apply/send`, {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: TEST_BASE_URL,
        "content-type": encoded.headers.get("content-type")!,
        "content-length": String(body.byteLength),
        "cf-connecting-ip": "203.0.113.7",
        ...headers,
      },
      body,
    }),
    { params: Promise.resolve({ roleId }) },
  );
  return { status: response.status, body: (await response.json()) as { ok: boolean; message?: string; error?: { code: string; message: string; fields?: Record<string, string> } } };
}

const OK_BODY = { ok: true, message: INTAKE_CONFIRMATION };

async function counts() {
  const db = getDb();
  const [p] = await db.select({ n: sql<number>`count(*)::int` }).from(person);
  const [a] = await db.select({ n: sql<number>`count(*)::int` }).from(application);
  const [d] = await db.select({ n: sql<number>`count(*)::int` }).from(document);
  return { people: p.n, applications: a.n, documents: d.n };
}

describe("story 4.1: apply for an open role", () => {
  let store: ReturnType<typeof memoryFileStore>;
  let human: HumanCheck;
  let tasks: AfterResponseTask[];
  let logs: MockInstance[];

  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
    human = "skipped";
    setHumanCheckForTests(async () => human);
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
    logs = (["error", "warn", "log", "info"] as const).map((m) => vi.spyOn(console, m));
  });

  afterEach(() => {
    // E04-REQ-40: nothing any test here logged carries a name, email, phone or file name.
    const printed = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    for (const secret of [SAM.name, "Quillfeather", SAM.email, SAM.phone, RESUME_NAME, "203.0.113.7"]) expect(printed).not.toContain(secret);
    for (const l of logs) l.mockRestore();
    setFileStoreForTests(null);
    setHumanCheckForTests(null);
    setAfterResponseForTests(null);
  });

  async function setup() {
    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const interviewer = actorFor(await addUser({ email: "ian@example.org", name: "Ian Interviewer", appRole: "interviewer" }));
    const listed = await openRole(hm, "Youth Pastor");
    const set = await updateRolePublic(hm, listed.id, { publicDescription: "Lead our youth.\nFull time.", takesApplications: true });
    expect(set.ok).toBe(true);
    return { hm, interviewer, listed };
  }

  it("Epic 16 story 1: a new application emails staff once, after the answer; a repeat does not", async () => {
    const { listed } = await setup();
    const send = vi.spyOn(email, "sendEmail").mockResolvedValue({ id: "x" });
    const toStaff = () => send.mock.calls.filter(([m]) => m.to === "hm@example.org");
    expect((await post(listed.id, {})).body).toMatchObject(OK_BODY);
    expect(toStaff()).toHaveLength(0);
    for (const task of tasks.splice(0)) await task();
    expect(toStaff()).toHaveLength(1);
    expect((await post(listed.id, {})).body).toMatchObject(OK_BODY);
    for (const task of tasks.splice(0)) await task();
    expect(toStaff()).toHaveLength(1);
    send.mockRestore();
  });

  it("E04-REQ-02, 03: only an Open role with online applications on is listed", async () => {
    const { hm, listed } = await setup();
    const offline = await openRole(hm, "Organist");
    await updateRolePublic(hm, offline.id, { publicDescription: "Play.", takesApplications: false });
    const onHold = await openRole(hm, "Custodian");
    await updateRolePublic(hm, onHold.id, { publicDescription: "Clean.", takesApplications: true });
    expect((await changeRoleStatus(hm, onHold.id, { to: "on_hold" })).ok).toBe(true);

    expect(await listJobs()).toEqual([{ id: listed.id, title: "Youth Pastor", publicDescription: "Lead our youth.\nFull time.", department: null, location: null, employmentType: null, listingHook: null, cardPhoto: null, applyBy: null, payMin: null, payMax: null, payUnit: null, updatedAt: expect.any(Date) }]);
    expect(await getJob(listed.id)).not.toBeNull();
    expect(await getJob(offline.id)).toBeNull();
    expect(await getJob(onHold.id)).toBeNull();
    expect(await getJob("not-a-uuid")).toBeNull();

    for (const roleId of [offline.id, onHold.id, "not-a-uuid"]) {
      const answer = await post(roleId, {});
      expect(answer.status).toBe(404);
      expect(answer.body.ok).toBe(false);
    }
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
    const refused = (await auditEvents()).filter((e) => e.action === "intake.refused");
    expect(refused.map((e) => e.details.reason)).toEqual(["not_listed", "not_listed", "not_listed"]);
  });

  it("E13-REQ-22: a role past its apply-by date refuses the public form with not_listed, and the application is not saved", async () => {
    const { hm, listed } = await setup();
    const yesterday = new Date(Date.now() - 36 * 3_600_000).toISOString().slice(0, 10);
    await ownerDb().execute(sql`update role set apply_by = ${yesterday}::date where id = ${listed.id}`);
    expect(await getJob(listed.id)).toBeNull();
    const answer = await post(listed.id, {});
    expect(answer.status).toBe(404);
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect((await auditEvents()).filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual(["not_listed"]);
    // The role itself is still Open (D13-2).
    expect((await getRole(hm, listed.id))?.role.status).toBe("open");
  });

  it("E13-REQ-03, 04, 05: the source is stored as its label; unknown or odd values never refuse; a repeat changes nothing", async () => {
    const { listed } = await setup();
    const stored = async () => (await getDb().select({ source: application.source }).from(application)).map((a) => a.source);
    expect(await post(listed.id, { fields: { source: "<b>x</b>" } })).toEqual({ status: 200, body: OK_BODY });
    expect(await stored()).toEqual(["Other (bxb)"]);
    // A repeat (same email and role) saves nothing new and does not change the stored source.
    expect(await post(listed.id, { fields: { source: "indeed" } })).toEqual({ status: 200, body: OK_BODY });
    expect(await stored()).toEqual(["Other (bxb)"]);
    const applied = (await auditEvents()).find((e) => e.action === "application.applied")!;
    expect(JSON.stringify(applied.details)).not.toContain("bxb");

    expect(await post(listed.id, { fields: { email: "two@example.org", source: " Indeed " } })).toEqual({ status: 200, body: OK_BODY });
    expect(await post(listed.id, { fields: { email: "three@example.org", source: "a".repeat(500) } })).toEqual({ status: 200, body: OK_BODY });
    expect(await post(listed.id, { fields: { email: "four@example.org", source: "%%%" } })).toEqual({ status: 200, body: OK_BODY });
    expect(await post(listed.id, { fields: { email: "five@example.org" } })).toEqual({ status: 200, body: OK_BODY });
    expect((await stored()).sort()).toEqual([null, null, "Indeed", "Other (bxb)", `Other (${"a".repeat(40)})`].sort());
  });

  it("E04-REQ-05, 08: a valid application creates the person, an Applied application in the first stage, the documents and the records", async () => {
    const { hm, listed } = await setup();
    const answer = await post(listed.id, { coverLetter: { name: "Cover.docx", bytes: DOCX } });
    expect(answer).toEqual({ status: 200, body: OK_BODY });

    const [app] = await getDb().select().from(application);
    expect(app.origin).toBe("applied");
    expect(app.createdBy).toBeNull();
    const role = (await getRole(hm, listed.id))!.role;
    expect(app.setupVersionId).toBe(role.currentVersion.id);
    expect(app.stageId).toBe(role.currentVersion.definition.stages[0].id);
    const [who] = await getDb().select().from(person).where(eq(person.id, app.personId));
    expect(who).toMatchObject({ name: SAM.name, firstName: "Samantha", lastName: "Quillfeather", email: SAM.email, phone: "+16305550100" });

    const docs = await getDb().select().from(document).orderBy(asc(document.fileName));
    expect(docs.map((d) => [d.fileName, d.uploadedBy])).toEqual([
      ["Cover.docx", null],
      [RESUME_NAME, null],
    ]);
    expect(store.keys().sort()).toEqual(docs.map((d) => `documents/${d.id}`).sort());
    const history = await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, app.id));
    expect(history.map((h) => h.kind).sort()).toEqual(["applied", "document_added", "document_added"]);
    expect(tasks).toHaveLength(4); // the staff alert (Epic 16 story 1), the acknowledgment (story 4.5) and text extraction of both documents, after the answer

    const events = (await auditEvents()).filter((e) => e.actorUserId === null);
    const applied = events.find((e) => e.action === "application.applied")!;
    expect(applied).toMatchObject({ outcome: "allowed", recordType: "application", recordId: app.id });
    expect(applied.details).toMatchObject({
      roleId: listed.id,
      applicationId: app.id,
      personId: app.personId,
      samePerson: false,
      documentCount: 2,
      elapsedBucket: "5-15m",
      actor: "public",
    });
    for (const e of await auditEvents()) expect(nonIdDetails(e.details, ENUMS), e.action).toEqual([]);
    expect(JSON.stringify(await auditEvents())).not.toContain("Quillfeather");

    // The profile shows the Applied candidate with the resume.
    const profile = await getApplication(hm, app.id, listed.id);
    expect(profile?.origin).toBe("applied");
    expect(profile?.history.find((h) => h.kind === "applied")).toBeTruthy();
  });

  it("story 15.1: phone and mailing address are required and checked; the address is stored on the application only, never logged", async () => {
    const { listed } = await setup();
    const blank = await post(listed.id, { fields: { phone: "", addressLine1: " ", addressCity: "", addressState: "", addressPostalCode: "" } });
    expect(blank.status).toBe(400);
    expect(blank.body.error?.fields).toMatchObject({
      phone: "Enter a 10-digit phone number",
      addressLine1: "Enter your street address.",
      addressCity: "Enter your city.",
      addressState: "Choose your state.",
      addressPostalCode: "Enter a 5-digit ZIP code.",
    });
    const bad = await post(listed.id, { fields: { phone: "555-0100", addressState: "ZZ", addressPostalCode: "6043" } });
    expect(bad.body.error?.fields).toMatchObject({
      phone: "Enter a 10-digit phone number",
      addressState: "Choose your state.",
      addressPostalCode: "Enter a 5-digit ZIP code.",
    });
    expect((await counts()).applications).toBe(0);

    const ok = await post(listed.id, { fields: { addressLine2: "Apt 2", addressState: "il", addressPostalCode: "60439-1234" } });
    expect(ok).toEqual({ status: 200, body: OK_BODY });
    const [app] = await getDb().select().from(application);
    expect(app).toMatchObject({
      contactPhone: "+16305550100",
      addressLine1: APPLY_CONTACT.addressLine1,
      addressLine2: "Apt 2",
      addressCity: APPLY_CONTACT.addressCity,
      addressState: "IL",
      addressPostalCode: "60439-1234",
    });
    const printed = JSON.stringify(await auditEvents());
    for (const secret of [APPLY_CONTACT.addressLine1, "Apt 2", "60439-1234"]) expect(printed).not.toContain(secret);
  });

  it("E04-REQ-06: a file over 10 MB, a PNG named .pdf or a .txt resume is refused, naming the file; nothing is stored", async () => {
    const { listed } = await setup();
    const big = new Uint8Array(11 * 1024 * 1024);
    big.set(PDF);
    const cases: [Part, RegExp][] = [
      [{ name: "Big resume.pdf", bytes: big }, /"Big resume\.pdf" is larger than the 10 MB limit\./],
      [{ name: "Photo resume.pdf", bytes: PNG }, /"Photo resume\.pdf" isn't a PDF or Word file\./],
      [{ name: "Resume.txt", bytes: enc("plain text") }, /"Resume\.txt" isn't a PDF or Word file\./],
    ];
    for (const [resume, message] of cases) {
      const answer = await post(listed.id, { resume });
      expect(answer.status, resume.name).toBe(400);
      expect(answer.body.error?.fields?.resume).toMatch(message);
    }
    const missing = await post(listed.id, { resume: null, fields: { firstName: "", lastName: " ", email: "nope" } });
    expect(missing.status).toBe(400);
    expect(missing.body.error?.fields).toMatchObject({ resume: "Choose your resume.", firstName: "Enter your first name.", lastName: "Enter your last name.", email: "Enter a valid email address" });
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
    const refused = (await auditEvents()).filter((e) => e.action === "intake.refused");
    expect(refused.map((e) => e.details.reason)).toEqual(["file", "file", "file", "file"]);
    expect(refused[3].details.fields).toEqual(["email", "firstName", "lastName", "resume"]);
  });

  it("E04-REQ-09: an existing person's email links to them and leaves their details unchanged", async () => {
    const { hm, listed } = await setup();
    const other = await openRole(hm, "Organist");
    await addCandidateOk(hm, other.id, { name: "Sam Q", email: SAM.email, phone: "(616) 555-9999" });
    const [before] = await getDb().select().from(person);

    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    const people = await getDb().select().from(person);
    expect(people).toEqual([before]);
    const apps = await getDb().select().from(application).where(eq(application.roleId, listed.id));
    expect(apps.map((a) => a.personId)).toEqual([before.id]);
    expect((await auditEvents()).find((e) => e.action === "application.applied")?.details.samePerson).toBe(true);
  });

  it("Q4 (story 6.11): a new application from an archived person un-archives them; each of their applications records why; the event says so", async () => {
    const { hm, listed } = await setup();
    const other = await openRole(hm, "Organist");
    const first = await addCandidateOk(hm, other.id, { name: "Sam Q", email: SAM.email, phone: "(616) 555-9999" });
    expect((await archiveCandidate(hm, first)).ok).toBe(true);
    expect((await getDb().select().from(person))[0].archivedAt).not.toBeNull();

    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });

    const [p] = await getDb().select().from(person);
    expect(p.archivedAt).toBeNull();
    expect(p.archivedBy).toBeNull();
    // The earlier application records the un-archive: no staff actor, the reason as `to`.
    const history = (await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, first))).filter((h) => h.kind === "unarchived");
    expect(history).toEqual([expect.objectContaining({ actorUserId: null, toValue: "new_application" })]);
    // The new application is visible in its role.
    const apps = await getDb().select().from(application).where(eq(application.roleId, listed.id));
    expect(apps).toHaveLength(1);
    expect(await getApplication(hm, apps[0].id)).not.toBeNull();
    expect((await auditEvents()).find((e) => e.action === "application.applied")?.details).toMatchObject({ samePerson: true, unarchived: true });
  });

  it("Q4: an application from a person who isn't archived reports unarchived: false and writes no unarchived history", async () => {
    const { hm, listed } = await setup();
    const other = await openRole(hm, "Organist");
    const first = await addCandidateOk(hm, other.id, { name: "Sam Q", email: SAM.email, phone: "(616) 555-9999" });
    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    expect((await auditEvents()).find((e) => e.action === "application.applied")?.details.unarchived).toBe(false);
    const history = (await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, first))).filter((h) => h.kind === "unarchived");
    expect(history).toHaveLength(0);
  });

  it("E04-REQ-10, 11: the same email for the same role again saves nothing new and answers the same", async () => {
    const { listed } = await setup();
    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    const before = await counts();
    const keys = store.keys();
    const again = await post(listed.id, { fields: { firstName: "Someone", lastName: "Else", email: SAM.email.toUpperCase() } });
    expect(again).toEqual({ status: 200, body: OK_BODY });
    expect(await counts()).toEqual(before);
    expect(store.keys()).toEqual(keys); // the repeat's stored file was deleted
    const [app] = await getDb().select().from(application);
    const repeated = (await auditEvents()).filter((e) => e.action === "application.apply_repeated");
    expect(repeated).toHaveLength(1);
    expect(repeated[0]).toMatchObject({ recordId: app.id, actorUserId: null, details: { roleId: listed.id, applicationId: app.id, actor: "public" } });
  });

  it("E04-REQ-12: a filled honeypot answers like success; a failed Turnstile check answers 400 to retry; neither saves anything", async () => {
    const { listed } = await setup();
    expect(await post(listed.id, { fields: { website: "http://spam.example" } })).toEqual({ status: 200, body: OK_BODY });
    human = "failed";
    const bot = await post(listed.id, { fields: { "cf-turnstile-response": "bad" } });
    expect(bot.status).toBe(400);
    expect(bot.body.error?.code).toBe("human_check_failed");
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
    const refused = (await auditEvents()).filter((e) => e.action === "intake.refused");
    expect(refused.map((e) => [e.outcome, e.details.reason, e.details.actor])).toEqual([
      ["refused", "honeypot", "public"],
      ["refused", "turnstile", "public"],
    ]);
    human = "passed";
    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    expect((await counts()).applications).toBe(1);
  });

  it("E04-REQ-13: the 11th application from one address in an hour saves nothing and answers the same", async () => {
    const { listed } = await setup();
    for (let i = 1; i <= 10; i++) {
      expect(await post(listed.id, { fields: { email: `person${i}@example.org` } })).toEqual({ status: 200, body: OK_BODY });
    }
    expect(await post(listed.id, { fields: { email: "person11@example.org" } })).toEqual({ status: 200, body: OK_BODY });
    expect((await counts()).applications).toBe(10);
    // Another address is not limited.
    expect(await post(listed.id, { fields: { email: "person12@example.org" } }, { "cf-connecting-ip": "198.51.100.4" })).toEqual({ status: 200, body: OK_BODY });
    expect((await counts()).applications).toBe(11);
    const refused = (await auditEvents()).filter((e) => e.action === "intake.refused");
    expect(refused.map((e) => e.details.reason)).toEqual(["rate_ip"]);

    // No address or email is stored in clear.
    const attempts = await getDb().select().from(intakeAttempt);
    expect(attempts.length).toBeGreaterThan(0);
    expect(JSON.stringify(attempts)).not.toMatch(/203\.0\.113|198\.51|example\.org/);
  });

  it("E04-REQ-13: the 4th application for one email and role in a day is refused", async () => {
    const { listed } = await setup();
    for (let i = 1; i <= 3; i++) {
      expect(await post(listed.id, {}, { "cf-connecting-ip": `198.51.100.${i}` })).toEqual({ status: 200, body: OK_BODY });
    }
    expect(await post(listed.id, {}, { "cf-connecting-ip": "198.51.100.9" })).toEqual({ status: 200, body: OK_BODY });
    const events = await auditEvents();
    expect(events.filter((e) => e.action === "application.apply_repeated")).toHaveLength(2);
    expect(events.filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual(["rate_email"]);
  });

  it("CSRF and size: a cross-site POST is 403, an oversize one 413, a GET 404; nothing saved", async () => {
    const { listed } = await setup();
    expect((await post(listed.id, {}, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post(listed.id, {}, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    const oversize = await applyRoute(
      new Request(`${TEST_BASE_URL}/jobs/${listed.id}/apply/send`, {
        method: "POST",
        headers: { host: "localhost:3000", origin: TEST_BASE_URL, "content-length": String(31 * 1024 * 1024), "content-type": "multipart/form-data; boundary=x" },
        body: "x",
      }),
      { params: Promise.resolve({ roleId: listed.id }) },
    );
    expect(oversize.status).toBe(413);
    expect((await applyRouteGet()).status).toBe(404);
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
  });

  it("a role closed between page load and submit refuses inside the transaction and deletes the stored files", async () => {
    const { hm, listed } = await setup();
    // Turn the role offline while the request is between the pre-check and the save: storage put runs in between.
    const put = store.put.bind(store);
    store.put = async (...args) => {
      await updateRolePublic(hm, listed.id, { publicDescription: "Lead our youth.", takesApplications: false });
      return put(...args);
    };
    const answer = await post(listed.id, {});
    expect(answer.status).toBe(404);
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
    expect((await auditEvents()).filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual(["not_listed"]);
  });

  it("a storage failure on the second file answers 503 and keeps nothing", async () => {
    const { listed } = await setup();
    const put = store.put.bind(store);
    let puts = 0;
    store.put = async (...args) => {
      puts += 1;
      if (puts === 2) throw new Error("storage down");
      return put(...args);
    };
    const answer = await post(listed.id, { coverLetter: { name: "Cover.docx", bytes: DOCX } });
    expect(answer.status).toBe(503);
    expect(answer.body.error?.code).toBe("storage_failed");
    expect(store.keys()).toEqual([]);
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
  });

  it("two first submissions with one new email at once: one person, one application, the loser's files deleted", async () => {
    const { listed } = await setup();
    const [a, b] = await Promise.all([
      post(listed.id, {}, { "cf-connecting-ip": "198.51.100.21" }),
      post(listed.id, {}, { "cf-connecting-ip": "198.51.100.22" }),
    ]);
    expect(a).toEqual({ status: 200, body: OK_BODY });
    expect(b).toEqual({ status: 200, body: OK_BODY });
    expect(await counts()).toEqual({ people: 1, applications: 1, documents: 1 });
    expect(store.keys()).toHaveLength(1);
    expect((await auditEvents()).filter((e) => e.action === "application.apply_repeated")).toHaveLength(1);
  });

  it("two first submissions with one new email to two listed roles at once: one person, one application in each role", async () => {
    const { hm, listed } = await setup();
    const other = await openRole(hm, "Organist");
    expect((await updateRolePublic(hm, other.id, { publicDescription: "Play.", takesApplications: true })).ok).toBe(true);
    const [a, b] = await Promise.all([
      post(listed.id, {}, { "cf-connecting-ip": "198.51.100.31" }),
      post(other.id, {}, { "cf-connecting-ip": "198.51.100.32" }),
    ]);
    expect(a).toEqual({ status: 200, body: OK_BODY });
    expect(b).toEqual({ status: 200, body: OK_BODY });
    expect(await counts()).toEqual({ people: 1, applications: 2, documents: 2 });
    const apps = await getDb().select().from(application);
    expect(new Set(apps.map((x) => x.roleId))).toEqual(new Set([listed.id, other.id]));
    expect(store.keys()).toHaveLength(2);
  });

  it("a missing or non-numeric content-length is 411; nothing saved", async () => {
    const { listed } = await setup();
    for (const length of [null, "abc", "12x"]) {
      const headers: Record<string, string> = { host: "localhost:3000", origin: TEST_BASE_URL, "content-type": "multipart/form-data; boundary=x" };
      if (length !== null) headers["content-length"] = length;
      const response = await applyRoute(
        new Request(`${TEST_BASE_URL}/jobs/${listed.id}/apply/send`, {
          method: "POST",
          headers,
          body: new ReadableStream({ start: (c) => (c.enqueue(enc("x")), c.close()) }),
          duplex: "half",
        } as RequestInit),
        { params: Promise.resolve({ roleId: listed.id }) },
      );
      expect(response.status, String(length)).toBe(411);
    }
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
  });

  it("a valid resume with a bad email records one invalid_input refusal naming the field", async () => {
    const { listed } = await setup();
    const answer = await post(listed.id, { fields: { email: "not-an-email" } });
    expect(answer.status).toBe(400);
    expect(answer.body.error?.fields).toEqual({ email: "Enter a valid email address" });
    const refused = (await auditEvents()).filter((e) => e.action === "intake.refused");
    expect(refused).toHaveLength(1);
    expect(refused[0].details).toMatchObject({ reason: "invalid_input", fields: ["email"] });
  });

  it("invalid submissions don't count toward the email limit: 3 invalid ones with one email do not block a valid 4th", async () => {
    const { listed } = await setup();
    for (let i = 0; i < 3; i++) {
      expect((await post(listed.id, { resume: { name: "Resume.txt", bytes: enc("x") } }, { "cf-connecting-ip": `198.51.100.${40 + i}` })).status).toBe(400);
    }
    expect(await post(listed.id, {}, { "cf-connecting-ip": "198.51.100.49" })).toEqual({ status: 200, body: OK_BODY });
    expect((await counts()).applications).toBe(1);
  });

  /** Attempt rows counted toward the limits (kind `apply`). */
  const applyAttempts = async () => (await getDb().select().from(intakeAttempt)).filter((a) => a.kind === "apply").length;

  it("E04-REQ-13: storage failing on 3 valid submissions for one email and role uses no slot; the 4th valid one is saved", async () => {
    const { listed } = await setup();
    const put = store.put.bind(store);
    store.put = async () => {
      throw new Error("storage down");
    };
    for (let i = 0; i < 3; i++) {
      const answer = await post(listed.id, {}, { "cf-connecting-ip": `198.51.100.${60 + i}` });
      expect(answer.status).toBe(503);
      expect(answer.body.error?.code).toBe("storage_failed");
    }
    expect(await applyAttempts()).toBe(0);
    store.put = put;
    expect(await post(listed.id, {}, { "cf-connecting-ip": "198.51.100.69" })).toEqual({ status: 200, body: OK_BODY });
    expect((await counts()).applications).toBe(1);
    expect((await auditEvents()).filter((e) => e.action === "intake.refused")).toEqual([]);
  });

  it("E04-REQ-13: a form changed or a role closed inside the save, 3 times each, uses no slot; the valid one after is saved", async () => {
    const { hm, listed } = await setup();
    const put = store.put.bind(store);
    // The form gains a new required question while the files are being stored (after the check, before the save).
    for (let i = 0; i < 3; i++) {
      store.put = async (...args) => {
        await saveSteps(hm, listed.id, { candidateSteps: [], formQuestions: [{ id: uuidv7(), label: `Question ${i}`, help: "", required: true }] });
        return put(...args);
      };
      const answer = await post(listed.id, {}, { "cf-connecting-ip": `198.51.100.${70 + i}` });
      expect(answer.status).toBe(409);
      expect(answer.body.error?.code).toBe("form_changed");
    }
    store.put = put;
    expect((await saveSteps(hm, listed.id, { candidateSteps: [], formQuestions: [] })).ok).toBe(true);
    // The role stops taking applications while the files are being stored, then is turned back on.
    for (let i = 0; i < 3; i++) {
      store.put = async (...args) => {
        await updateRolePublic(hm, listed.id, { publicDescription: "Lead our youth.", takesApplications: false });
        return put(...args);
      };
      const answer = await post(listed.id, {}, { "cf-connecting-ip": `198.51.100.${80 + i}` });
      expect(answer.status).toBe(404);
      expect((await updateRolePublic(hm, listed.id, { publicDescription: "Lead our youth.", takesApplications: true })).ok).toBe(true);
    }
    store.put = put;
    expect(await applyAttempts()).toBe(0);
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
    expect(await post(listed.id, {}, { "cf-connecting-ip": "198.51.100.89" })).toEqual({ status: 200, body: OK_BODY });
    expect((await counts()).applications).toBe(1);
    expect((await auditEvents()).filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual([
      "invalid_input",
      "invalid_input",
      "invalid_input",
      "not_listed",
      "not_listed",
      "not_listed",
    ]);
  });

  it("E04-REQ-13: still limited: an application and 2 repeats for one email and role in a day, then a 4th saves nothing, answers the same, intake.refused rate_email", async () => {
    const { listed } = await setup();
    for (let i = 0; i < 3; i++) expect(await post(listed.id, {}, { "cf-connecting-ip": `198.51.100.${90 + i}` })).toEqual({ status: 200, body: OK_BODY });
    // One application and two repeats: each counted once per key.
    expect(await applyAttempts()).toBe(6);
    expect(await post(listed.id, {}, { "cf-connecting-ip": "198.51.100.99" })).toEqual({ status: 200, body: OK_BODY });
    expect(await applyAttempts()).toBe(6);
    expect((await counts()).applications).toBe(1);
    expect(store.keys()).toHaveLength(1);
    const events = await auditEvents();
    expect(events.filter((e) => e.action === "application.apply_repeated")).toHaveLength(2);
    expect(events.filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual(["rate_email"]);
  });

  it("E04-REQ-13: the limit reached while the files are stored is refused inside the save: same answer, nothing saved, files deleted, no attempt counted", async () => {
    const { listed } = await setup();
    const keys = await applyKeys("203.0.113.7", SAM.email, listed.id);
    const put = store.put.bind(store);
    store.put = async (...args) => {
      // Three other submissions for this email and role are counted while this one's files are being stored.
      await getDb()
        .insert(intakeAttempt)
        .values([0, 1, 2].map(() => ({ id: uuidv7(), kind: "apply" as const, keyHash: keys.emailRole!, createdAt: new Date() })));
      return put(...args);
    };
    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
    expect(await applyAttempts()).toBe(3);
    expect((await auditEvents()).filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual(["rate_email"]);
  });

  it("an intake storage failure logs intake.store_failed, and intake.orphan_delete_failed when the cleanup fails (error kind only)", async () => {
    const { listed } = await setup();
    let puts = 0;
    const put = store.put.bind(store);
    store.put = async (...args) => {
      puts += 1;
      if (puts === 2) throw new Error("storage down");
      return put(...args);
    };
    store.delete = async () => {
      throw new Error("delete down");
    };
    const answer = await post(listed.id, { coverLetter: { name: "Cover.docx", bytes: DOCX } });
    expect(answer.status).toBe(503);
    const calls = logs.flatMap((l) => l.mock.calls);
    expect(calls).toContainEqual(["intake.store_failed", { error: "Error" }]);
    expect(calls).toContainEqual(["intake.orphan_delete_failed", { error: "Error" }]);
    expect(calls.map((c) => c[0]).filter((e) => typeof e === "string" && e.startsWith("candidate_step."))).toEqual([]);
  });

  it("E04-REQ-13: a repeat counts its address and its email-and-role key exactly once each", async () => {
    const { listed } = await setup();
    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    expect((await auditEvents()).filter((e) => e.action === "application.apply_repeated")).toHaveLength(1);
    const keys = await applyKeys("203.0.113.7", SAM.email, listed.id);
    const rows = (await getDb().select().from(intakeAttempt)).filter((a) => a.kind === "apply");
    expect(rows.filter((r) => r.keyHash === keys.address)).toHaveLength(2);
    expect(rows.filter((r) => r.keyHash === keys.emailRole)).toHaveLength(2);
  });

  it("past 20 refusals from one address in an hour, refusals still answer the same but write no more audit rows", async () => {
    const { listed } = await setup();
    for (let i = 0; i < 21; i++) {
      expect(await post(listed.id, { fields: { website: "spam" } })).toEqual({ status: 200, body: OK_BODY });
    }
    expect((await auditEvents()).filter((e) => e.action === "intake.refused")).toHaveLength(20);
    // Another address is still recorded.
    await post(listed.id, { fields: { website: "spam" } }, { "cf-connecting-ip": "198.51.100.77" });
    expect((await auditEvents()).filter((e) => e.action === "intake.refused")).toHaveLength(21);
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
  });

  it("Turnstile unavailable answers 503, records nothing and saves nothing", async () => {
    const { listed } = await setup();
    human = "unavailable";
    const answer = await post(listed.id, {});
    expect(answer).toEqual({
      status: 503,
      body: { ok: false, error: { code: "human_check_unavailable", message: "We couldn't check the form just now. Please try again in a few minutes." } },
    });
    expect((await auditEvents()).filter((e) => e.action === "intake.refused")).toEqual([]);
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
  });

  it("with TURNSTILE_SITE_KEY set the apply page renders the widget with data-action TURNSTILE_ACTION", async () => {
    const { listed } = await setup();
    vi.stubEnv("TURNSTILE_SITE_KEY", "site-key-123");
    try {
      const { renderToStaticMarkup } = await import("react-dom/server");
      const { default: ApplyPage } = await import("@/app/(apply)/jobs/[roleId]/apply/page");
      const { TURNSTILE_ACTION } = await import("@/src/platform/captcha");
      const html = renderToStaticMarkup(await ApplyPage({ params: Promise.resolve({ roleId: listed.id }) }));
      const widget = html.match(/<div[^>]*class="cf-turnstile"[^>]*>/)?.[0] ?? "";
      expect(widget).toContain('data-sitekey="site-key-123"');
      expect(widget).toContain(`data-action="${TURNSTILE_ACTION}"`);
      expect(TURNSTILE_ACTION).toBe("apply");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("E04-REQ-01, 39: the hiring manager sets the public fields; an interviewer is refused and recorded", async () => {
    const { hm, interviewer, listed } = await setup();
    const refused = await updateRolePublic(interviewer, listed.id, { publicDescription: "Hacked", takesApplications: false });
    expect(refused).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const events = await auditEvents();
    const refusal = events.filter((e) => e.action === "role.updated" && e.outcome === "refused");
    expect(refusal).toHaveLength(1);
    expect(refusal[0]).toMatchObject({ actorUserId: interviewer.userId, recordId: listed.id });
    expect((await getRole(hm, listed.id))!.role.publicDescription).toBe("Lead our youth.\nFull time.");

    const noDescription = await updateRolePublic(hm, listed.id, { publicDescription: "  ", takesApplications: true });
    expect(noDescription).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { publicDescription: expect.stringMatching(/public description/) } } });
    const tooLong = await updateRolePublic(hm, listed.id, { publicDescription: "x".repeat(5001), takesApplications: false });
    expect(tooLong.ok).toBe(false);

    const off = await updateRolePublic(hm, listed.id, { publicDescription: "Lead our youth.\r\nFull time.", takesApplications: false });
    expect(off.ok && off.data.takesApplications).toBe(false);
    const updated = (await auditEvents()).filter((e) => e.action === "role.updated" && e.outcome === "allowed");
    expect(updated.at(-1)!.details).toEqual({ fields: ["takesApplications"], takesApplications: false });
    expect(JSON.stringify(updated)).not.toContain("youth");
    expect(await listJobs()).toEqual([]);
  });

  it("the cron tick deletes intake attempts older than 2 days and records the count as the system", async () => {
    const { listed } = await setup();
    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    const now = new Date();
    expect(await pruneIntakeAttempts(now)).toBe(0);
    expect(await pruneIntakeAttempts(new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000))).toBe(2);
    expect(await getDb().select().from(intakeAttempt)).toEqual([]);
    const pruned = (await auditEvents()).filter((e) => e.action === "intake_attempt.pruned");
    expect(pruned).toHaveLength(1);
    expect(pruned[0].details).toEqual({ count: 2, actor: "system" });
  });
});

describe("the Turnstile adapter (AD-E4-4)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const TOKEN = "turnstile-token-XYZ123";
  const IP = "192.0.2.55";

  it("unless both keys are set the check is skipped without calling out", async () => {
    const { verifyHuman } = await import("@/src/platform/captcha");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    vi.stubEnv("TURNSTILE_SITE_KEY", "site");
    expect(await verifyHuman(TOKEN, IP)).toBe("skipped");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubEnv("TURNSTILE_SITE_KEY", "");
    expect(await verifyHuman(TOKEN, IP)).toBe("skipped");
    expect(error).toHaveBeenCalledWith("turnstile.misconfigured", { missing: "TURNSTILE_SITE_KEY" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("with both keys: success false fails, success true passes, HTTP 500 or a network error is unavailable; no token or address is logged", async () => {
    const { verifyHuman } = await import("@/src/platform/captcha");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubEnv("TURNSTILE_SITE_KEY", "site");
    const logs = (["error", "warn", "log", "info"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: false }));
    expect(await verifyHuman(TOKEN, IP)).toBe("failed");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, hostname: "localhost", action: "apply" }));
    expect(await verifyHuman(TOKEN, IP)).toBe("passed");
    fetchSpy.mockResolvedValueOnce(new Response("oops", { status: 500 }));
    expect(await verifyHuman(TOKEN, IP)).toBe("unavailable");
    fetchSpy.mockRejectedValueOnce(new TypeError(`fetch failed ${TOKEN} ${IP}`));
    expect(await verifyHuman(TOKEN, IP)).toBe("unavailable");
    expect(await verifyHuman(null, IP)).toBe("failed");
    expect(fetchSpy).toHaveBeenCalledTimes(4);
    const printed = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    expect(printed).not.toContain(TOKEN);
    expect(printed).not.toContain(IP);
  });

  it("siteverify must report BETTER_AUTH_URL's host and the apply action: a mismatch of either fails, both matching passes", async () => {
    const { TURNSTILE_ACTION, verifyHuman } = await import("@/src/platform/captcha");
    expect(TURNSTILE_ACTION).toBe("apply");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubEnv("TURNSTILE_SITE_KEY", "site");
    vi.stubEnv("BETTER_AUTH_URL", "https://hiring.example.org");
    const logs = (["error", "warn", "log", "info"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, hostname: "evil.example", action: "apply" }));
    expect(await verifyHuman(TOKEN, IP)).toBe("failed");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, hostname: "hiring.example.org", action: "login" }));
    expect(await verifyHuman(TOKEN, IP)).toBe("failed");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, hostname: "hiring.example.org" }));
    expect(await verifyHuman(TOKEN, IP)).toBe("failed");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, hostname: "hiring.example.org", action: "apply" }));
    expect(await verifyHuman(TOKEN, IP)).toBe("passed");
    // An unset or unparsable BETTER_AUTH_URL skips only the hostname comparison.
    vi.stubEnv("BETTER_AUTH_URL", "not a url");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, hostname: "anything.example", action: "apply" }));
    expect(await verifyHuman(TOKEN, IP)).toBe("passed");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, hostname: "anything.example", action: "other" }));
    expect(await verifyHuman(TOKEN, IP)).toBe("failed");
    const printed = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    for (const secret of [TOKEN, IP, "evil.example", "hiring.example.org"]) expect(printed).not.toContain(secret);
  });
});

describe("elapsedBucket (counter-metric)", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  const ago = (minutes: number) => String(now.getTime() - minutes * 60_000);
  it.each([
    [undefined, "unknown"],
    ["", "unknown"],
    ["abc", "unknown"],
    [String(now.getTime() + 60_000), "unknown"],
    [ago(0), "<5m"],
    [ago(4.99), "<5m"],
    [ago(5), "5-15m"],
    [ago(14.99), "5-15m"],
    [ago(15), "15-30m"],
    [ago(29.99), "15-30m"],
    [ago(30), ">30m"],
  ])("%s → %s", (startedAt, bucket) => {
    expect(elapsedBucket(startedAt, now)).toBe(bucket);
  });
});
