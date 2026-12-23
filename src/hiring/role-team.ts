import { and, asc, eq, inArray, notInArray } from "drizzle-orm";
import * as z from "zod";
import { user } from "@/src/core/schema";
import { CANDIDATE_VIEWERS } from "@/src/identity/permissions";
import type { Tx } from "@/src/platform/db";
import { HiringInputError } from "./errors";
import * as schema from "./schema";

/**
 * A role's hiring lead and team (Epic 16 story 2). Takes an open transaction
 * and checks no permission: callers reach it through `src/access/role-team.ts`.
 * Staff accounts only; no applicant data.
 */

export type StaffPerson = { userId: string; name: string; active: boolean };

export type RoleTeam = {
  lead: StaffPerson | null;
  members: StaffPerson[];
  /** "Only the hiring lead, team and admins can see this role". */
  limited: boolean;
};

export const roleTeamSchema = z.object({
  leadId: z.preprocess((v) => (v === "" ? null : (v ?? null)), z.uuid({ error: "Choose someone from the list." }).nullable()),
  memberIds: z.array(z.uuid({ error: "Choose someone from the list." })).max(200).default([]),
  limited: z.boolean().default(false),
});
export type RoleTeamInput = z.infer<typeof roleTeamSchema>;

export async function getRoleTeamTx(tx: Tx, roleId: string): Promise<RoleTeam | null> {
  const [role] = await tx
    .select({ leadId: schema.role.hiringLeadId, limited: schema.role.limitedToTeam })
    .from(schema.role)
    .where(eq(schema.role.id, roleId));
  if (!role) return null;
  const members = await tx
    .select({ userId: user.id, name: user.name, active: user.active })
    .from(schema.roleTeamMember)
    .innerJoin(user, eq(user.id, schema.roleTeamMember.userId))
    .where(eq(schema.roleTeamMember.roleId, roleId))
    .orderBy(asc(user.name), asc(user.id));
  const [lead] = role.leadId
    ? await tx.select({ userId: user.id, name: user.name, active: user.active }).from(user).where(eq(user.id, role.leadId))
    : [];
  return { lead: lead ?? null, members, limited: role.limited };
}

/** The people who can be picked: every active account that may view candidates. */
export async function listStaffTx(tx: Tx): Promise<{ userId: string; name: string }[]> {
  return tx.select({ userId: user.id, name: user.name }).from(user).where(and(eq(user.active, true), inArray(user.appRole, CANDIDATE_VIEWERS))).orderBy(asc(user.name), asc(user.id));
}

export type RoleTeamChange = { changed: boolean; leadId: string | null; memberIds: string[]; limited: boolean };

/**
 * Saves the lead, team and limit. The lead is not also listed as a member.
 * Someone new must be an active account; anyone already there may stay.
 * `keeps` refuses a limit that would hide the role from whoever is saving it.
 */
export async function saveRoleTeamTx(tx: Tx, roleId: string, input: RoleTeamInput, keeps: (team: { leadId: string | null; memberIds: string[]; limited: boolean }) => boolean): Promise<RoleTeamChange | null> {
  const [role] = await tx
    .select({ leadId: schema.role.hiringLeadId, limited: schema.role.limitedToTeam })
    .from(schema.role)
    .where(eq(schema.role.id, roleId))
    .for("update");
  if (!role) return null;
  const leadId = input.leadId;
  const memberIds = [...new Set(input.memberIds)].filter((id) => id !== leadId).sort();
  const before = (await tx.select({ id: schema.roleTeamMember.userId }).from(schema.roleTeamMember).where(eq(schema.roleTeamMember.roleId, roleId)))
    .map((r) => r.id)
    .sort();

  // Someone who lost hiring access is refused even if already on the team (story 19.1). A deactivated person already there stays.
  const chosen = [...memberIds, ...(leadId ? [leadId] : [])];
  if (chosen.length > 0) {
    const barred = await tx.select({ id: user.id, active: user.active }).from(user).where(and(inArray(user.id, chosen), notInArray(user.appRole, CANDIDATE_VIEWERS)));
    if (barred.some((p) => p.active || (p.id !== role.leadId && !before.includes(p.id)))) throw new HiringInputError("invalid_input", "Choose someone from the list.");
  }

  const added = [...memberIds, ...(leadId ? [leadId] : [])].filter((id) => id !== role.leadId && !before.includes(id));
  if (added.length > 0) {
    const found = await tx.select({ id: user.id }).from(user).where(and(inArray(user.id, added), eq(user.active, true)));
    if (found.length !== added.length) throw new HiringInputError("invalid_input", "Choose someone from the list.");
  }
  if (!keeps({ leadId, memberIds, limited: input.limited })) {
    const message = "Add yourself as hiring lead or team member, or you won't be able to see this role.";
    throw new HiringInputError("invalid_input", message, { limited: message });
  }

  const result = { leadId, memberIds, limited: input.limited };
  if (leadId === role.leadId && input.limited === role.limited && before.join() === memberIds.join()) return { changed: false, ...result };
  await tx.update(schema.role).set({ hiringLeadId: leadId, limitedToTeam: input.limited, updatedAt: new Date() }).where(eq(schema.role.id, roleId));
  await tx
    .delete(schema.roleTeamMember)
    .where(memberIds.length ? and(eq(schema.roleTeamMember.roleId, roleId), notInArray(schema.roleTeamMember.userId, memberIds)) : eq(schema.roleTeamMember.roleId, roleId));
  if (memberIds.length) await tx.insert(schema.roleTeamMember).values(memberIds.map((userId) => ({ roleId, userId }))).onConflictDoNothing();
  return { changed: true, ...result };
}
