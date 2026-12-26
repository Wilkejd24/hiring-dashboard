import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it } from "vitest";

/**
 * Story 5.3 (E05-REQ-24..31, 40, INV-5, INV-9, AD-28): the no-contact flag,
 * computed on read with an injected `now`, and Log contact.
 */

const { getApplication } = await import("@/data/access/candidates");
const { listContacts, logContact } = await import("@/data/access/messages");
const { getRole, listRoles, changeRoleStatus } = await import("@/data/access/roles");
const { daysSince, isStale } = await import("@/data/comms/contacts");
const { contactWays } = await import("@/data/comms/model");
const { CONTACT_WAY_LABELS } = await import("@/data/hiring/history-list");
const { loggedContact, message } = await import("@/data/comms/schema");
const { application, applicationHistory, role } = await import("@/data/hiring/schema");
const { getDb } = await import("@/data/platform/db");
const { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase } = await import("./helpers");

/** Noon in Chicago on 2026-12-15 (CST, UTC−6). */
const NOW = new Date("2026-12-15T18:00:00Z");
const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);
const ENUMS = new Set(["phone", "outside_email", "in_person", "other", "message.send"]);

async function setup() {
  const hm = actorFor(await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const roleA = await openRole(hm, "Youth Pastor");
  return { hm, chad, roleA };
}

async function candidate(hm: Parameters<typeof addCandidateOk>[0], roleId: string, name: string, createdDaysAgo: number) {
  const id = await addCandidateOk(hm, roleId, { name, email: `${name.split(" ")[0].toLowerCase()}@example.org` });
  await ownerDb().update(application).set({ createdAt: daysAgo(createdDaysAgo) }).where(eq(application.id, id));
  return id;
}

async function addMessage(applicationId: string, status: "sent" | "failed" | "sending", at: Date) {
  const id = uuidv7();
  await ownerDb()
    .insert(message)
    .values({
      id,
      applicationId,
      kind: "update",
      toEmail: "x@example.org",
      subject: "Hello",
      body: "Hi",
      status,
      idempotencyKey: id,
      sentAt: status === "sent" ? at : null,
      failure: status === "failed" ? "refused" : null,
      createdAt: at,
      updatedAt: at,
    });
}

async function contactOf(hm: Parameters<typeof getRole>[0], roleId: string, applicationId: string) {
  const page = await getRole(hm, roleId, NOW);
  return page!.lastContact[applicationId];
}

describe("no-contact flag and Log contact", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it("daysSince counts church calendar days; isStale needs open, a live role and 14 days", () => {
    // 11:30 PM Chicago on Dec 14 is Dec 15 in UTC: one calendar day before noon Dec 15.
    expect(daysSince(new Date("2026-12-15T05:30:00Z"), NOW)).toBe(1);
    expect(daysSince(new Date("2026-12-15T06:30:00Z"), NOW)).toBe(0);
    expect(daysSince("2026-12-01", NOW)).toBe(14);
    expect(daysSince("2026-12-16", NOW)).toBe(0);
    expect(isStale(14, null, "open")).toBe(true);
    expect(isStale(14, null, "on_hold")).toBe(true);
    expect(isStale(13, null, "open")).toBe(false);
    expect(isStale(30, "declined", "open")).toBe(false);
    for (const status of ["draft", "filled", "closed"]) expect(isStale(30, null, status)).toBe(false);
  });

  it("E05-REQ-24, 25, 26: created 15 days ago with no contact is flagged, 15 days", async () => {
    const { hm, roleA } = await setup();
    const sam = await candidate(hm, roleA.id, "Sam Rivera", 15);
    expect(await contactOf(hm, roleA.id, sam)).toEqual({ lastContactOn: "2026-11-30", daysSinceContact: 15, noContact: true });
    const { lastContact } = await listContacts(hm, sam, NOW);
    expect(lastContact).toEqual({ lastContactOn: "2026-11-30", daysSinceContact: 15, noContact: true });
  });

  it("E05-REQ-25: 13 days is not flagged; 14 days is", async () => {
    const { hm, roleA } = await setup();
    const a = await candidate(hm, roleA.id, "Amy Thirteen", 13);
    const b = await candidate(hm, roleA.id, "Ben Fourteen", 14);
    expect(await contactOf(hm, roleA.id, a)).toMatchObject({ daysSinceContact: 13, noContact: false });
    expect(await contactOf(hm, roleA.id, b)).toMatchObject({ daysSinceContact: 14, noContact: true });
  });

  it("E05-REQ-24: a Sent message 3 days ago resets the clock", async () => {
    const { hm, roleA } = await setup();
    const sam = await candidate(hm, roleA.id, "Sam Rivera", 30);
    await addMessage(sam, "sent", daysAgo(3));
    expect(await contactOf(hm, roleA.id, sam)).toEqual({ lastContactOn: "2026-12-12", daysSinceContact: 3, noContact: false });
  });

  it("E05-REQ-31: a Failed or Sending message doesn't count", async () => {
    const { hm, roleA } = await setup();
    const sam = await candidate(hm, roleA.id, "Sam Rivera", 20);
    await addMessage(sam, "failed", daysAgo(1));
    await addMessage(sam, "sending", daysAgo(1));
    expect(await contactOf(hm, roleA.id, sam)).toMatchObject({ daysSinceContact: 20, noContact: true });
  });

  it("E05-REQ-25: a declined application and Draft, Filled or Closed roles are not flagged; On Hold is", async () => {
    const { hm, roleA } = await setup();
    const declined = await candidate(hm, roleA.id, "Dee Clined", 30);
    await ownerDb().update(application).set({ outcome: "declined", outcomeReason: "Not a fit", decidedAt: daysAgo(20) }).where(eq(application.id, declined));
    const open = await candidate(hm, roleA.id, "Olive Open", 30);
    expect(await contactOf(hm, roleA.id, declined)).toMatchObject({ daysSinceContact: 30, noContact: false });
    expect(await contactOf(hm, roleA.id, open)).toMatchObject({ noContact: true });

    for (const status of ["on_hold", "draft", "filled", "closed"] as const) {
      const ended = status === "filled" || status === "closed";
      await ownerDb().update(role).set({ status, attachmentCount: ended ? 0 : null }).where(eq(role.id, roleA.id));
      expect(await contactOf(hm, roleA.id, open), status).toMatchObject({ noContact: status === "on_hold" });
      const home = (await listRoles(hm, NOW)).find((r) => r.id === roleA.id)!;
      expect(home.noContactCount, status).toBe(status === "on_hold" ? 1 : 0);
    }
  });

  it("E05-REQ-27: the roles home counts flagged applications per role", async () => {
    const { hm, roleA } = await setup();
    const roleB = await openRole(hm, "Worship Leader");
    await candidate(hm, roleA.id, "Sam Rivera", 20);
    await candidate(hm, roleA.id, "Ana Lopez", 14);
    await candidate(hm, roleA.id, "Fresh Face", 2);
    await candidate(hm, roleB.id, "Bo Recent", 5);
    const home = await listRoles(hm, NOW);
    expect(home.find((r) => r.id === roleA.id)?.noContactCount).toBe(2);
    expect(home.find((r) => r.id === roleB.id)?.noContactCount).toBe(0);
  });

  it("E05-REQ-28, 29, INV-9: a phone call logged today clears the flag, shows on the profile and in the history; the event holds no note", async () => {
    const { hm, roleA } = await setup();
    const sam = await candidate(hm, roleA.id, "Sam Rivera", 20);
    const result = await logContact(hm, sam, { contactedOn: "2026-12-15", way: "phone", note: "Left voicemail", isDecision: false }, NOW);
    expect(result).toMatchObject({ ok: true, data: { contactId: expect.any(String) } });
    if (!result.ok) return;

    expect(await contactOf(hm, roleA.id, sam)).toEqual({ lastContactOn: "2026-12-15", daysSinceContact: 0, noContact: false });
    expect((await listRoles(hm, NOW)).find((r) => r.id === roleA.id)?.noContactCount).toBe(0);

    const { contacts } = await listContacts(hm, sam, NOW);
    expect(contacts).toEqual([
      expect.objectContaining({ id: result.data.contactId, contactedOn: "2026-12-15", way: "phone", note: "Left voicemail", isDecision: false, loggedByName: "Justin Wilke" }),
    ]);

    const [entry] = await getDb().select().from(applicationHistory).where(eq(applicationHistory.kind, "contact_logged"));
    expect(entry).toMatchObject({ applicationId: sam, actorUserId: hm.userId, toValue: "phone", subjectId: result.data.contactId, reason: null, fromValue: null });
    const profile = (await getApplication(hm, sam))!;
    expect(profile.history[0]).toMatchObject({ kind: "contact_logged", actorName: "Justin Wilke", to: "phone" });

    const [event] = (await auditEvents()).filter((e) => e.action === "contact.logged");
    expect(event).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "logged_contact", recordId: result.data.contactId });
    expect(event.details).toEqual({ applicationId: sam, roleId: roleA.id, way: "phone", isDecision: false });
    expect(nonIdDetails(event.details, ENUMS)).toEqual([]);
    expect(JSON.stringify(event.details)).not.toMatch(/voicemail/i);
  });

  it("E05-REQ-28: an older logged contact counts as its own day", async () => {
    const { hm, roleA } = await setup();
    const sam = await candidate(hm, roleA.id, "Sam Rivera", 40);
    expect(await logContact(hm, sam, { contactedOn: "2026-11-30", way: "outside_email", note: "", isDecision: false }, NOW)).toMatchObject({ ok: true });
    expect(await contactOf(hm, roleA.id, sam)).toEqual({ lastContactOn: "2026-11-30", daysSinceContact: 15, noContact: true });
    const [row] = await getDb().select().from(loggedContact);
    expect(row.note).toBeNull();
  });

  it("E05-REQ-28: tomorrow in Chicago is refused; nothing stored", async () => {
    const { hm, roleA } = await setup();
    const sam = await candidate(hm, roleA.id, "Sam Rivera", 20);
    // 11 PM Chicago on Dec 15 is already Dec 16 in UTC: Dec 16 is still tomorrow.
    const lateEvening = new Date("2026-12-16T05:00:00Z");
    const result = await logContact(hm, sam, { contactedOn: "2026-12-16", way: "phone", note: "", isDecision: false }, lateEvening);
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { contactedOn: "Choose today or an earlier date." } } });
    expect(await logContact(hm, sam, { contactedOn: "2026-12-15", way: "phone", note: "", isDecision: false }, lateEvening)).toMatchObject({ ok: true });
    expect(await getDb().select().from(loggedContact)).toHaveLength(1);
  });

  it("E05-REQ-28: a date more than 365 days before today (Chicago) is refused; exactly 365 is allowed", async () => {
    const { hm, roleA } = await setup();
    const sam = await candidate(hm, roleA.id, "Sam Rivera", 20);
    for (const contactedOn of ["1900-01-01", "2025-12-14"]) {
      expect(await logContact(hm, sam, { contactedOn, way: "phone", note: "", isDecision: false }, NOW), contactedOn).toMatchObject({
        ok: false,
        error: { code: "invalid_input", fields: { contactedOn: "Choose a date within the last year." } },
      });
    }
    expect(await logContact(hm, sam, { contactedOn: "2025-12-15", way: "phone", note: "", isDecision: false }, NOW)).toMatchObject({ ok: true });
    expect(await getDb().select().from(loggedContact)).toHaveLength(1);
  });

  it("the history's copy of the way labels (Hiring never imports Comms) covers exactly contactWays", () => {
    expect(Object.keys(CONTACT_WAY_LABELS).sort()).toEqual([...contactWays].sort());
  });

  it("E05-REQ-28: a 1,001-character note and an unknown way are field errors", async () => {
    const { hm, roleA } = await setup();
    const sam = await candidate(hm, roleA.id, "Sam Rivera", 20);
    const long = await logContact(hm, sam, { contactedOn: "2026-12-15", way: "phone", note: "x".repeat(1001), isDecision: false }, NOW);
    expect(long).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { note: "Keep the note to 1,000 characters or fewer." } } });
    expect(await logContact(hm, sam, { contactedOn: "2026-12-15", way: "phone", note: "x".repeat(1000), isDecision: false }, NOW)).toMatchObject({ ok: true });
    const way = await logContact(hm, sam, { contactedOn: "2026-12-15", way: "carrier_pigeon", note: "", isDecision: false }, NOW);
    expect(way).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { way: expect.any(String) } } });
    const date = await logContact(hm, sam, { contactedOn: "15/12/2026", way: "phone", note: "", isDecision: false }, NOW);
    expect(date).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { contactedOn: expect.any(String) } } });
    expect(await logContact(hm, "0193c000-0000-7000-8000-0000000000ff", { contactedOn: "2026-12-15", way: "phone", note: "", isDecision: false }, NOW)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await getDb().select().from(loggedContact)).toHaveLength(1);
  });

  it("E05-REQ-30: a contact logged as the decision is stored as one, on an ended application too", async () => {
    const { hm, roleA } = await setup();
    const sam = await candidate(hm, roleA.id, "Sam Rivera", 20);
    await ownerDb().update(application).set({ outcome: "declined", outcomeReason: "Not a fit", decidedAt: daysAgo(1) }).where(eq(application.id, sam));
    expect(await logContact(hm, sam, { contactedOn: "2026-12-15", way: "in_person", note: "Told him in person", isDecision: true }, NOW)).toMatchObject({ ok: true });
    const { contacts } = await listContacts(hm, sam, NOW);
    expect(contacts[0]).toMatchObject({ way: "in_person", isDecision: true });
    const [event] = (await auditEvents()).filter((e) => e.action === "contact.logged");
    expect(event.details).toMatchObject({ way: "in_person", isDecision: true });
  });

  it("E05-REQ-40, D7: an interviewer is refused (recorded) and still sees logged contacts and the flag", async () => {
    const { hm, chad, roleA } = await setup();
    const sam = await candidate(hm, roleA.id, "Sam Rivera", 20);
    expect(await logContact(hm, sam, { contactedOn: "2026-11-20", way: "phone", note: "Called", isDecision: false }, NOW)).toMatchObject({ ok: true });

    expect(await logContact(chad, sam, { contactedOn: "2026-12-15", way: "phone", note: "Hi", isDecision: false }, NOW)).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    // Refused before validation: invalid input from an interviewer is still a recorded refusal.
    expect(await logContact(chad, sam, { way: "nope" }, NOW)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const refused = (await auditEvents()).filter((e) => e.outcome === "refused");
    expect(refused.map((e) => [e.action, e.actorUserId, e.details])).toEqual([
      ["contact.logged", chad.userId, { permission: "message.send" }],
      ["contact.logged", chad.userId, { permission: "message.send" }],
    ]);
    expect(await getDb().select().from(loggedContact)).toHaveLength(1);

    const seen = await listContacts(chad, sam, NOW);
    expect(seen.contacts).toHaveLength(1);
    expect(seen.lastContact).toMatchObject({ daysSinceContact: 20, noContact: true });
    expect((await getRole(chad, roleA.id, NOW))!.lastContact[sam]).toMatchObject({ noContact: true });
    expect((await listRoles(chad, NOW)).find((r) => r.id === roleA.id)?.noContactCount).toBe(1);
  });

  it("putting a role On Hold keeps its flags (computed on read, nothing stored)", async () => {
    const { hm, roleA } = await setup();
    await candidate(hm, roleA.id, "Sam Rivera", 20);
    expect((await listRoles(hm, NOW)).find((r) => r.id === roleA.id)?.noContactCount).toBe(1);
    expect(await changeRoleStatus(hm, roleA.id, { to: "on_hold" })).toMatchObject({ ok: true });
    expect((await listRoles(hm, NOW)).find((r) => r.id === roleA.id)?.noContactCount).toBe(1);
  });
});
