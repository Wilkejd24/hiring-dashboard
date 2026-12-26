import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { type UserActor } from "@/data/access";
import { getAlertSettings, sendNewApplicantAlerts, setAllAlerts, setRoleAlerts } from "@/data/access/applicant-alerts";
import { addCandidate } from "@/data/access/candidates";
import { saveRoleTeam } from "@/data/access/role-team";
import { user } from "@/data/core/schema";
import { getDb } from "@/data/platform/db";
import * as email from "@/data/platform/email";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

/** Epic 16 story 1: who is told about a new application, and what the email holds. */

const NAME = "Quentin Applicant";
let admin: UserActor, manager: UserActor, lead: UserActor, member: UserActor;
let roleId: string, applicationId: string;
let send: MockInstance<typeof email.sendEmail>;

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "a@example.org", name: "Ada Admin", appRole: "admin" }));
  manager = actorFor(await addUser({ email: "h@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  lead = actorFor(await addUser({ email: "l@example.org", name: "Lee Lead", appRole: "interviewer" }));
  member = actorFor(await addUser({ email: "m@example.org", name: "Mel Member", appRole: "interviewer" }));
  roleId = (await openRole(admin, "Youth Pastor")).id;
  applicationId = await addCandidateOk(admin, roleId, { name: NAME, email: "quentin@example.com" });
  send = vi.spyOn(email, "sendEmail").mockResolvedValue({ id: "x" });
});
afterEach(() => vi.restoreAllMocks());

const team = async (input: { leadId?: string; memberIds?: string[]; limited?: boolean }) =>
  expect(await saveRoleTeam(admin, roleId, { leadId: input.leadId ?? "", memberIds: input.memberIds ?? [], limited: input.limited ?? false })).toMatchObject({ ok: true });

async function toldFor() {
  send.mockClear();
  await sendNewApplicantAlerts(applicationId);
  return send.mock.calls.map(([m]) => m.to).sort();
}

describe("new applicant alerts", () => {
  it("emails the lead, plus members who asked", async () => {
    await team({ leadId: lead.userId, memberIds: [member.userId] });
    expect(await toldFor()).toEqual(["l@example.org"]);
    expect(await setRoleAlerts(member, roleId, true)).toMatchObject({ ok: true });
    expect(await toldFor()).toEqual(["l@example.org", "m@example.org"]);
    // Saving the team again keeps the choice.
    await team({ leadId: lead.userId, memberIds: [member.userId] });
    expect((await getAlertSettings(member)).roles).toEqual([{ roleId, title: "Youth Pastor", lead: false, on: true }]);
  });

  it("with no lead, emails hiring managers, else admins", async () => {
    expect(await toldFor()).toEqual(["h@example.org"]);
    await getDb().update(user).set({ active: false }).where(eq(user.id, manager.userId));
    expect(await toldFor()).toEqual(["a@example.org"]);
  });

  it("never emails someone who can't see a limited role", async () => {
    await team({ memberIds: [member.userId], limited: true });
    expect(await toldFor()).toEqual(["a@example.org"]);
    expect(await setRoleAlerts(member, roleId, true)).toMatchObject({ ok: true });
    expect(await toldFor()).toEqual(["a@example.org", "m@example.org"]);
    expect(await setRoleAlerts(manager, roleId, true)).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });

  it("respects the person's own switch without widening the list", async () => {
    expect(await setAllAlerts(manager, false)).toMatchObject({ ok: true });
    expect(await toldFor()).toEqual([]);
    expect((await getAlertSettings(manager)).enabled).toBe(false);
  });

  it("names the applicant and the role and links to the profile, with no contact details", async () => {
    await sendNewApplicantAlerts(applicationId);
    const message = send.mock.calls[0][0];
    expect(message.subject).toBe("New applicant for Youth Pastor");
    expect(message.text).toContain(`${NAME} applied for Youth Pastor.`);
    expect(message.text).toContain(`/roles/${roleId}/applications/${applicationId}`);
    expect(JSON.stringify(message)).not.toContain("quentin@example.com");
    expect(message.idempotencyKey).toBe(`applicant-alert:${applicationId}:${manager.userId}`);
  });

  it("swallows a failed send, logging no applicant data", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    send.mockRejectedValue(new Error(`refused ${NAME} h@example.org`));
    await expect(sendNewApplicantAlerts(applicationId)).resolves.toBeUndefined();
    expect(JSON.stringify(log.mock.calls)).not.toContain(NAME);
    expect((await auditEvents()).find((e) => e.action === "applicant_alert.sent")!.details).toMatchObject({ recipientUserIds: [], failedCount: 1 });
  });

  it("sends nothing for a manual add", async () => {
    await addCandidate(admin, roleId, { name: "By Hand", email: "hand@example.com" });
    expect(send).not.toHaveBeenCalled();
  });
});
