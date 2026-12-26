// An applicant also in a limited role, and setting the team.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { addCandidate, getApplication, updateApplicant } from "@/data/access/candidates";
import { confirmImport } from "@/data/access/import-confirm";
import { previewImport } from "@/data/access/import";
import { keepInMind, listKeepInMind, removeFromKeepInMind } from "@/data/access/keep-in-mind";
import { isRecordAllowed } from "@/data/access/role-limit";
import { getRole } from "@/data/access/roles";
import { saveRoleTeam } from "@/data/access/role-team";
import { application } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { addCandidateOk, auditEvents } from "./helpers";
import { NAME, HEADER, admin, lead, member, outsider, interviewer, roleId, openRoleId, applicationId, invite, refused, setUpFile } from "./role-limit-setup";

setUpFile();

describe("an applicant who is also in a limited role", () => {
  it("is not linked by someone who only guesses the email address", async () => {
    for (const input of [{}, { confirmSamePerson: true }]) {
      const added = await addCandidate(outsider, openRoleId, { name: "Guess", email: "quentin@example.com", ...input });
      expect(added).toMatchObject({ ok: false, error: { code: "forbidden", message: "Only an admin can add this email address here." } });
      expect(JSON.stringify(added)).not.toContain(NAME);
    }
    expect(await getDb().select().from(application).where(eq(application.roleId, openRoleId))).toHaveLength(0);
  });

  it("gives nothing away about the limited role itself", async () => {
    await refused(() => addCandidate(outsider, roleId, { name: "Guess", email: "quentin@example.com", confirmSamePerson: true }));
  });

  it("is skipped by an import from outside the team", async () => {
    const cols = HEADER.split(",").length;
    const csv = { text: `${HEADER}\nGuess,quentin@example.com${",".repeat(cols - 2)}\n`, name: "export.csv" };
    const preview = await previewImport(outsider, openRoleId, { csv });
    expect(preview).toMatchObject({ ok: true, data: { counts: { create: 0, linked: 0, skipped: 1 } } });
    expect(JSON.stringify(preview)).not.toContain(NAME);
    expect(await confirmImport(outsider, openRoleId, { csv, zip: null })).toMatchObject({ ok: true, data: { imported: 0, skippedRows: 1 } });
    expect(await getDb().select().from(application).where(eq(application.roleId, openRoleId))).toHaveLength(0);
  });

  it("keeps the shared name, email and phone to people who see every application", async () => {
    const openId = await addCandidateOk(admin, openRoleId, { name: NAME, email: "quentin@example.com" });
    await refused(() => updateApplicant(outsider, openId, { name: NAME, email: "redirect@example.com" }));
    await refused(() => updateApplicant(outsider, openId, { name: "Renamed", email: "quentin@example.com" }));
    expect(await updateApplicant(outsider, openId, { name: NAME, email: "quentin@example.com", source: "Referral" })).toMatchObject({ ok: true });
    expect(await updateApplicant(lead, openId, { name: "Q. Hidden", email: "quentin@example.com", source: "Referral" })).toMatchObject({ ok: true });
  });

  it("keeps the keep-in-mind note, and changing the mark, to people who see every application", async () => {
    const openId = await addCandidateOk(admin, openRoleId, { name: NAME, email: "quentin@example.com" });
    expect(await keepInMind(lead, applicationId, { note: "Said in the closed search" })).toMatchObject({ ok: true });
    expect((await getApplication(outsider, openId))!.keptInMind).toEqual({ note: null });
    expect((await listKeepInMind(outsider)).map((k) => k.note)).toEqual([null]);
    await refused(() => keepInMind(outsider, openId, { note: "Changed" }));
    const { personId } = (await listKeepInMind(lead))[0]!;
    await refused(() => removeFromKeepInMind(outsider, personId));
    expect((await listKeepInMind(lead)).map((k) => k.note)).toEqual(["Said in the closed search"]);
    expect((await getApplication(lead, openId))!.keptInMind).toEqual({ note: "Said in the closed search" });
    expect(await removeFromKeepInMind(lead, personId)).toMatchObject({ ok: true, data: { removed: true } });
  });

  it("lets an invited hiring manager answer only their own interview, and no onboarding", async () => {
    const theirs = await invite(outsider.userId);
    const others = await invite(interviewer.userId);
    const viewer = { userId: outsider.userId, appRole: outsider.appRole };
    const confirm = (id: string) => isRecordAllowed(getDb(), viewer, { permission: "message.send", action: "interview.confirmed", record: { type: "interview", id } });
    expect(await confirm(theirs)).toBe(true);
    expect(await confirm(others)).toBe(false);
  });
});

describe("the hiring team", () => {
  it("is off by default, and everyone sees every role", async () => {
    expect((await getRole(outsider, openRoleId))!.team).toEqual({ lead: null, members: [], limited: false });
  });

  it("refuses a limit that would hide the role from whoever sets it, and records changes by id", async () => {
    const result = await saveRoleTeam(outsider, openRoleId, { leadId: lead.userId, memberIds: [], limited: true });
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await saveRoleTeam(outsider, openRoleId, { leadId: outsider.userId, memberIds: [outsider.userId, member.userId], limited: true })).toMatchObject({ ok: true });
    expect((await getRole(outsider, openRoleId))!.team).toMatchObject({ lead: { userId: outsider.userId }, members: [{ userId: member.userId }], limited: true });
    const event = (await auditEvents()).filter((e) => e.action === "role.team_changed" && e.outcome === "allowed").at(-1)!;
    expect(event.details).toEqual({ hiringLeadId: outsider.userId, teamUserIds: [member.userId], limited: true });
  });

  it("is refused to an interviewer", async () => {
    expect(await saveRoleTeam(member, roleId, { leadId: member.userId, memberIds: [], limited: false })).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });
});
