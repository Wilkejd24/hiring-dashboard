import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { addCandidate, getApplication, updateApplicant } from "@/src/access/candidates";
import { changeRoleStatus, createRole, getRole } from "@/src/access/roles";
import { person } from "@/src/core/schema";
import { permissions } from "@/src/identity/permissions";
import { applicationOrigins, historyKinds, roleStatuses } from "@/src/hiring/model";
import { application, applicationHistory, roleSetupVersion } from "@/src/hiring/schema";
import { getDb } from "@/src/platform/db";
import { v7 as uuidv7 } from "uuid";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase } from "./helpers";

async function people() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const interviewer = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  return { hm, interviewer, admin };
}

const SAM = { name: "Sam Rivera", email: "sam.rivera@example.org", source: "Referral" };

describe("candidates", () => {
  beforeEach(resetDatabase);

  it("E02-REQ-10, 11, 12: adds Sam by hand: person and application, origin Added, first stage, current version", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const result = await addCandidate(hm, r.id, { ...SAM, phone: " (616) 555-0142 " });
    expect(result).toMatchObject({ ok: true, data: { status: "created", roleId: r.id } });
    if (!result.ok || result.data.status !== "created") return;
    const id = result.data.applicationId;

    const [app] = await getDb().select().from(application).where(eq(application.id, id));
    const [v1] = await getDb().select().from(roleSetupVersion).where(eq(roleSetupVersion.roleId, r.id));
    expect(app).toMatchObject({ origin: "added", source: "Referral", setupVersionId: v1.id, stageId: v1.definition.stages[0].id, outcome: null, createdBy: hm.userId });
    const [p] = await getDb().select().from(person).where(eq(person.id, app.personId));
    expect(p).toMatchObject({ name: "Sam Rivera", email: "sam.rivera@example.org", phone: "+16165550142" });
    expect(await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, id))).toEqual([
      expect.objectContaining({ kind: "added", actorUserId: hm.userId, toValue: v1.definition.stages[0].id, reason: null }),
    ]);

    const profile = (await getApplication(hm, id))!;
    expect(profile).toMatchObject({
      person: { name: "Sam Rivera", email: "sam.rivera@example.org" },
      origin: "added",
      setupVersion: 1,
      stage: { name: "Applied", versionTag: null },
      otherApplications: [],
    });
    const [created] = (await auditEvents()).filter((e) => e.action === "application.created");
    expect(created).toMatchObject({ actorUserId: hm.userId, recordType: "application", recordId: id, outcome: "allowed" });
    expect(created.details).toEqual({
      roleId: r.id,
      personId: app.personId,
      setupVersionId: v1.id,
      stageId: app.stageId,
      origin: "added",
      samePerson: false,
    });
  });

  it("only the name is required; a missing name is a field error and nothing is saved", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    expect(await addCandidate(hm, r.id, { name: " ", email: "bad" })).toMatchObject({
      ok: false,
      error: { code: "invalid_input", fields: { name: "Enter the candidate's name.", email: expect.any(String) } },
    });
    expect(await getDb().select().from(person)).toHaveLength(0);
    expect(await addCandidate(hm, r.id, { name: "Jordan Park", email: "", phone: "", source: "" })).toMatchObject({ ok: true, data: { status: "created" } });
    const [p] = await getDb().select().from(person);
    expect(p).toMatchObject({ email: null, phone: null });
  });

  it("E02-REQ-47: adding to a Draft, Filled or Closed role is refused and creates nothing", async () => {
    const { hm } = await people();
    const draft = await createRole(hm, { title: "Draft role", ministerial: false, worksWithMinors: false });
    if (!draft.ok) throw new Error("create failed");
    const filled = await openRole(hm, "Filled role");
    await changeRoleStatus(hm, filled.id, { to: "filled", attachmentCount: 0 });
    const closed = await openRole(hm, "Closed role");
    await changeRoleStatus(hm, closed.id, { to: "closed", attachmentCount: 0 });
    const onHold = await openRole(hm, "On hold role");
    await changeRoleStatus(hm, onHold.id, { to: "on_hold" });

    for (const id of [draft.data.id, filled.id, closed.id]) {
      expect(await addCandidate(hm, id, { name: "Sam Rivera" })).toMatchObject({ ok: false, error: { code: "role_not_accepting" } });
      expect(await addCandidate(hm, id, { ...SAM })).toMatchObject({ ok: false, error: { code: "role_not_accepting" } });
    }
    expect(await getDb().select().from(person)).toHaveLength(0);
    expect(await getDb().select().from(application)).toHaveLength(0);
    expect(await addCandidate(hm, onHold.id, { name: "Sam Rivera" })).toMatchObject({ ok: true, data: { status: "created" } });
  });

  it("E02-REQ-13, 14: the same email on another role shows Same person first, then links one person to two applications", async () => {
    const { hm } = await people();
    const leader = await openRole(hm, "Worship Leader");
    const first = await addCandidateOk(hm, leader.id, SAM);
    await getDb()
      .update(application)
      .set({ outcome: "declined", outcomeReason: "Seeded", decidedAt: new Date() })
      .where(eq(application.id, first));
    const pastor = await openRole(hm, "Youth Pastor");

    const notice = await addCandidate(hm, pastor.id, { name: "Samuel Rivera", email: " SAM.Rivera@example.org " });
    expect(notice).toEqual({ ok: true, data: { status: "same_person", personName: "Sam Rivera", otherRoles: ["Worship Leader"] } });
    expect(await getDb().select().from(application)).toHaveLength(1);
    const [viewed] = (await auditEvents()).filter((e) => e.action === "applicant.viewed");
    const [p] = await getDb().select().from(person);
    expect(viewed).toMatchObject({ recordType: "person", recordId: p.id, details: { roleId: pastor.id, otherApplicationCount: 1 } });

    const confirmed = await addCandidate(hm, pastor.id, { name: "Samuel Rivera", email: "sam.rivera@example.org", confirmSamePerson: true });
    expect(confirmed).toMatchObject({ ok: true, data: { status: "created" } });
    if (!confirmed.ok || confirmed.data.status !== "created") return;
    expect(await getDb().select().from(person)).toHaveLength(1);
    expect(await getDb().select().from(application)).toHaveLength(2);

    const profile = (await getApplication(hm, confirmed.data.applicationId))!;
    expect(profile.person.name).toBe("Sam Rivera"); // linked, not renamed
    expect(profile.otherApplications).toEqual([
      expect.objectContaining({ id: first, roleId: leader.id, roleTitle: "Worship Leader", outcome: "declined" }),
    ]);
    const created = (await auditEvents()).filter((e) => e.action === "application.created").at(-1)!;
    expect(created.details).toMatchObject({ personId: p.id, samePerson: true });
  });

  it("E02-REQ-40: the same email in the same role is refused and returns the existing application", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const first = await addCandidateOk(hm, r.id, SAM);
    for (const confirmSamePerson of [false, true]) {
      const again = await addCandidate(hm, r.id, { name: "Sam R", email: "Sam.Rivera@example.org", confirmSamePerson });
      expect(again).toEqual({ ok: true, data: { status: "duplicate", applicationId: first, roleId: r.id } });
    }
    expect(await getDb().select().from(application)).toHaveLength(1);
    expect((await auditEvents()).filter((e) => e.action === "application.created")).toHaveLength(1);
  });

  it("two adds of one new email at once make one person", async () => {
    const { hm } = await people();
    const a = await openRole(hm, "Role A");
    const b = await openRole(hm, "Role B");
    const results = await Promise.all([
      addCandidate(hm, a.id, { ...SAM, confirmSamePerson: true }),
      addCandidate(hm, b.id, { ...SAM, confirmSamePerson: true }),
    ]);
    for (const r of results) expect(r.ok).toBe(true);
    expect(await getDb().select().from(person)).toHaveLength(1);
  });

  it("E02-REQ-15: an applicant without email is marked on the list; adding one clears it", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const id = await addCandidateOk(hm, r.id, { name: "Jordan Park" });
    expect((await getRole(hm, r.id))!.applications.find((a) => a.id === id)!.hasEmail).toBe(false);
    expect((await getApplication(hm, id))!.person.email).toBeNull();

    expect(await updateApplicant(hm, id, { name: "Jordan Park", email: "jordan@example.org" })).toMatchObject({ ok: true, data: { changed: true } });
    expect((await getRole(hm, r.id))!.applications.find((a) => a.id === id)!.hasEmail).toBe(true);
    expect((await getApplication(hm, id))!.person.email).toBe("jordan@example.org");
  });

  it("E02-REQ-51, 52: name and phone edits save with applicant.updated; another applicant's email is refused naming them", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const ana = await addCandidateOk(hm, r.id, { name: "Ana Cruz", email: "ana@example.org" });
    const jordan = await addCandidateOk(hm, r.id, { name: "Jordan Park", source: "Walk-in" });

    const saved = await updateApplicant(hm, jordan, { name: "Jordan A. Park", phone: "(616) 555-0100", source: "Walk-in" });
    expect(saved).toMatchObject({ ok: true, data: { changed: true } });
    const [updated] = (await auditEvents()).filter((e) => e.action === "applicant.updated");
    const personId = (await getApplication(hm, jordan))!.person.id;
    expect(updated).toMatchObject({ recordType: "person", recordId: personId, details: { applicationId: jordan, fields: ["name", "phone"] } });

    const conflict = await updateApplicant(hm, jordan, { name: "Jordan A. Park", email: " ANA@example.org ", phone: "(616) 555-0100", source: "Walk-in" });
    const anaPerson = (await getApplication(hm, ana))!.person.id;
    expect(conflict).toEqual({
      ok: false,
      error: {
        code: "email_taken",
        message: "This email address belongs to Ana Cruz.",
        fields: { email: "This email address belongs to Ana Cruz." },
        details: { personId: anaPerson, name: "Ana Cruz", applicationId: ana, roleId: r.id },
      },
    });
    expect((await getApplication(hm, jordan))!.person.email).toBeNull();

    // No change: no event.
    await updateApplicant(hm, jordan, { name: "Jordan A. Park", phone: "(616) 555-0100", source: "Walk-in" });
    expect((await auditEvents()).filter((e) => e.action === "applicant.updated")).toHaveLength(1);
    // Keeping one's own email (any case) is not a conflict.
    expect(await updateApplicant(hm, ana, { name: "Ana Cruz", email: "ANA@example.org" })).toMatchObject({ ok: true });
  });

  it("E02-REQ-43, INV-1, INV-9: an interviewer's adds and edits are refused and recorded; the profile is readable", async () => {
    const { hm, interviewer } = await people();
    const r = await openRole(hm);
    const id = await addCandidateOk(hm, r.id, SAM);
    const before = (await auditEvents()).length;

    const add = await addCandidate(interviewer, r.id, { name: "Chad's friend" });
    const edit = await updateApplicant(interviewer, id, { name: "Changed" });
    for (const result of [add, edit]) {
      expect(result).toEqual({ ok: false, error: { code: "forbidden", message: "Only the hiring manager can do that." } });
    }
    const refusals = (await auditEvents()).slice(before);
    expect(refusals).toMatchObject([
      { action: "application.created", outcome: "refused", actorUserId: interviewer.userId, details: { permission: "candidate.manage" } },
      { action: "applicant.updated", outcome: "refused", actorUserId: interviewer.userId, recordId: id },
    ]);
    expect(await getDb().select().from(application)).toHaveLength(1);
    expect((await getApplication(interviewer, id))!.person.name).toBe("Sam Rivera");
    expect((await getRole(interviewer, r.id))!.applications).toHaveLength(1);
  });

  it("E02-REQ-50: an admin can add and edit candidates", async () => {
    const { admin } = await people();
    const r = await openRole(admin);
    const id = await addCandidateOk(admin, r.id, SAM);
    expect(await updateApplicant(admin, id, { ...SAM, phone: "(616) 555-0199" })).toMatchObject({ ok: true });
    expect(await getApplication(admin, id)).not.toBeNull();
    expect((await auditEvents()).every((e) => e.outcome === "allowed")).toBe(true);
  });

  it("unknown or malformed application ids: null with no event", async () => {
    const { hm } = await people();
    expect(await getApplication(hm, uuidv7())).toBeNull();
    expect(await getApplication(hm, "nope")).toBeNull();
    expect(await updateApplicant(hm, uuidv7(), { name: "X" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await auditEvents()).toHaveLength(0);
  });

  it("INV-9: a profile opened under another role's URL is null with no event", async () => {
    const { hm } = await people();
    const leader = await openRole(hm, "Worship Leader");
    const pastor = await openRole(hm, "Youth Pastor");
    const id = await addCandidateOk(hm, leader.id, SAM);
    const before = (await auditEvents()).length;
    expect(await getApplication(hm, id, pastor.id)).toBeNull();
    expect(await getApplication(hm, id, "nope")).toBeNull();
    expect((await auditEvents()).length).toBe(before);
    expect((await getApplication(hm, id, leader.id))!.role.id).toBe(leader.id);
    expect((await auditEvents()).filter((e) => e.action === "application.viewed")).toHaveLength(1);
  });

  it("E02-REQ-42, AD-15: candidate events hold only ids, enum values and counts — no names, emails, phones or sources", async () => {
    const { hm, interviewer } = await people();
    const leader = await openRole(hm, "Worship Leader");
    const pastor = await openRole(hm, "Youth Pastor");
    const first = await addCandidateOk(hm, leader.id, { ...SAM, phone: "(616) 555-0142" });
    await addCandidate(hm, pastor.id, SAM); // same_person notice
    const second = await addCandidateOk(hm, pastor.id, SAM);
    await addCandidate(hm, pastor.id, SAM); // duplicate
    await updateApplicant(hm, second, { name: "Sam Q. Rivera", email: "sam.q@example.org", phone: "(616) 555-9999", source: "Church website" });
    await getApplication(interviewer, first);
    await getRole(interviewer, pastor.id);
    await addCandidate(interviewer, pastor.id, { name: "Refused Person" });

    const events = await auditEvents();
    for (const action of ["application.created", "applicant.viewed", "applicant.updated", "application.viewed", "role.viewed"]) {
      expect(events.some((e) => e.action === action), action).toBe(true);
    }
    const enums = new Set<string>([...roleStatuses, ...applicationOrigins, ...historyKinds, ...permissions, "name", "email", "phone", "source"]);
    for (const e of events) {
      expect(nonIdDetails(e.details, enums), `${e.action} ${JSON.stringify(e.details)}`).toEqual([]);
      // Ids are random UUIDs, so one can contain "555" by chance; check the text with the ids taken out.
      const withoutIds = JSON.stringify(e.details).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "");
      expect(withoutIds).not.toMatch(/Sam|Rivera|example\.org|555|Referral|Church website|Refused Person|Worship|Youth/);
    }
  });
});
