// What a valid application creates, and what the form refuses.

import { APPLY_CONTACT } from "./apply-contact";
import { asc, eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { archiveCandidate, getApplication } from "@/data/access/candidates";
import { getJob, listJobs } from "@/data/access/public";
import { changeRoleStatus, getRole, updateRolePublic } from "@/data/access/roles";
import { document, person } from "@/data/core/schema";
import { application, applicationHistory } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import * as email from "@/data/platform/email";
import { addCandidateOk, auditEvents, nonIdDetails, openRole, ownerDb } from "./helpers";
import { enc, PDF, DOCX, PNG, SAM, RESUME_NAME, ENUMS, type Part, post, OK_BODY, counts, store, tasks, setup, suiteHooks } from "./intake-setup";

describe("story 4.1: apply for an open role", () => {
  suiteHooks();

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
});
