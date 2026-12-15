import { asc, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { POST as applyRoute, GET as applyRouteGet } from "@/app/(apply)/jobs/[roleId]/apply/route";
import { getApplication } from "@/src/access/candidates";
import { getJob, INTAKE_CONFIRMATION, intakeRefusals, listJobs, pruneIntakeAttempts } from "@/src/access/public";
import { changeRoleStatus, getRole, updateRolePublic } from "@/src/access/roles";
import { documentMediaTypes } from "@/src/core/document-types";
import { document, person } from "@/src/core/schema";
import { elapsedBuckets } from "@/src/hiring/intake";
import { application, applicationHistory, intakeAttempt } from "@/src/hiring/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/src/http/after-response";
import { setHumanCheckForTests, type HumanCheck } from "@/src/platform/captcha";
import { getDb } from "@/src/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/src/platform/files";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

const enc = (text: string) => new TextEncoder().encode(text);
const PDF = enc("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");
const DOCX = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...enc("word/document.xml")]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

const SAM = { name: "Samantha Quillfeather", email: "sam.quillfeather@example.org", phone: "555-0100" };
const RESUME_NAME = "Quillfeather resume.pdf";

const ENUMS = new Set<string>([...documentMediaTypes, ...intakeRefusals, ...elapsedBuckets, "public", "system", "applied", "added", "draft", "open", "on_hold", "publicDescription", "takesApplications"]);

type Part = { name: string; bytes: Uint8Array };

async function post(
  roleId: string,
  parts: { fields?: Record<string, string>; resume?: Part | null; coverLetter?: Part | null },
  headers: Record<string, string> = {},
) {
  const form = new FormData();
  const fields = { name: SAM.name, email: SAM.email, phone: SAM.phone, startedAt: String(Date.now() - 7 * 60_000), ...parts.fields };
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  const resume = parts.resume === undefined ? { name: RESUME_NAME, bytes: PDF } : parts.resume;
  if (resume) form.set("resume", new File([resume.bytes as Uint8Array<ArrayBuffer>], resume.name));
  if (parts.coverLetter) form.set("coverLetter", new File([parts.coverLetter.bytes as Uint8Array<ArrayBuffer>], parts.coverLetter.name));
  const encoded = new Request("http://x/", { method: "POST", body: form });
  const body = new Uint8Array(await encoded.arrayBuffer());
  const response = await applyRoute(
    new Request(`${TEST_BASE_URL}/jobs/${roleId}/apply`, {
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

  it("E04-REQ-02, 03: only an Open role with online applications on is listed", async () => {
    const { hm, listed } = await setup();
    const offline = await openRole(hm, "Organist");
    await updateRolePublic(hm, offline.id, { publicDescription: "Play.", takesApplications: false });
    const onHold = await openRole(hm, "Custodian");
    await updateRolePublic(hm, onHold.id, { publicDescription: "Clean.", takesApplications: true });
    expect((await changeRoleStatus(hm, onHold.id, { to: "on_hold" })).ok).toBe(true);

    expect(await listJobs()).toEqual([{ id: listed.id, title: "Youth Pastor", publicDescription: "Lead our youth.\nFull time." }]);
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
    expect(who).toMatchObject({ name: SAM.name, email: SAM.email, phone: SAM.phone });

    const docs = await getDb().select().from(document).orderBy(asc(document.fileName));
    expect(docs.map((d) => [d.fileName, d.uploadedBy])).toEqual([
      ["Cover.docx", null],
      [RESUME_NAME, null],
    ]);
    expect(store.keys().sort()).toEqual(docs.map((d) => `documents/${d.id}`).sort());
    const history = await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, app.id));
    expect(history.map((h) => h.kind).sort()).toEqual(["applied", "document_added", "document_added"]);
    expect(tasks).toHaveLength(2); // text extraction of both documents, after the answer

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
    const missing = await post(listed.id, { resume: null, fields: { name: "", email: "nope" } });
    expect(missing.status).toBe(400);
    expect(missing.body.error?.fields).toMatchObject({ resume: "Choose your resume.", name: "Enter your name.", email: "Enter a valid email address." });
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
    const refused = (await auditEvents()).filter((e) => e.action === "intake.refused");
    expect(refused.map((e) => e.details.reason)).toEqual(["file", "file", "file", "file"]);
    expect(refused[3].details.fields).toEqual(["email", "name", "resume"]);
  });

  it("E04-REQ-09: an existing person's email links to them and leaves their details unchanged", async () => {
    const { hm, listed } = await setup();
    const other = await openRole(hm, "Organist");
    await addCandidateOk(hm, other.id, { name: "Sam Q", email: SAM.email, phone: "555-9999" });
    const [before] = await getDb().select().from(person);

    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    const people = await getDb().select().from(person);
    expect(people).toEqual([before]);
    const apps = await getDb().select().from(application).where(eq(application.roleId, listed.id));
    expect(apps.map((a) => a.personId)).toEqual([before.id]);
    expect((await auditEvents()).find((e) => e.action === "application.applied")?.details.samePerson).toBe(true);
  });

  it("E04-REQ-10, 11: the same email for the same role again saves nothing new and answers the same", async () => {
    const { listed } = await setup();
    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    const before = await counts();
    const keys = store.keys();
    const again = await post(listed.id, { fields: { name: "Someone Else", email: SAM.email.toUpperCase() } });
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
      new Request(`${TEST_BASE_URL}/jobs/${listed.id}/apply`, {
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
  afterEach(() => vi.unstubAllEnvs());

  it("without a secret the check is skipped; with one, a missing token fails without calling out", async () => {
    const { verifyHuman } = await import("@/src/platform/captcha");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect(await verifyHuman("anything", "203.0.113.7")).toBe("skipped");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "test-secret");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(await verifyHuman(null, null)).toBe("failed");
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
