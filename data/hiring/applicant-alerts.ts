import { and, asc, eq, not, notInArray, or, sql, type SQL } from "drizzle-orm";
import { person, user } from "@/data/core/schema";
import type { Access } from "@/data/identity/permissions";
import { accessColumns, whoCan } from "@/data/identity/who-can";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";

/**
 * Who is emailed about a new online application, and each person's own choices
 * (Epic 16 story 1). Takes an open transaction and checks no permission: callers
 * reach it through `data/access/applicant-alerts.ts`, which also applies the
 * limited-role rule.
 */

export type AlertRecipient = { userId: string; email: string; alerts: boolean } & Access;

export type NewApplicant = {
  applicationId: string;
  roleId: string;
  roleTitle: string;
  /** The only applicant detail an alert carries: no address, phone, answers or files. */
  name: string;
  /** Lead (if active) and members who asked, before the fallback. */
  team: AlertRecipient[];
  hasLead: boolean;
  /** Used when there is no lead. */
  hiringManagers: AlertRecipient[];
  admins: AlertRecipient[];
};

const recipient = { userId: user.id, email: user.email, ...accessColumns, alerts: user.applicantAlerts };

export async function newApplicantTx(tx: Tx, applicationId: string): Promise<NewApplicant | null> {
  const [app] = await tx
    .select({ roleId: schema.role.id, roleTitle: schema.role.title, leadId: schema.role.hiringLeadId, name: person.name })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  // Who may still be emailed about candidates, decided now (story 19.1): a lead who lost access counts as no lead.
  const current = and(eq(user.active, true), whoCan("candidate.view"));
  const [lead] = app.leadId ? await tx.select(recipient).from(user).where(and(eq(user.id, app.leadId), current)) : [];
  const members = await tx
    .select(recipient)
    .from(schema.roleTeamMember)
    .innerJoin(user, eq(user.id, schema.roleTeamMember.userId))
    .where(and(eq(schema.roleTeamMember.roleId, app.roleId), eq(schema.roleTeamMember.newApplicantAlerts, true), current));
  const whoIs = (which: SQL | undefined) => tx.select(recipient).from(user).where(and(which, eq(user.active, true))).orderBy(asc(user.id));
  return {
    applicationId,
    roleId: app.roleId,
    roleTitle: app.roleTitle,
    name: app.name,
    team: [...(lead ? [lead] : []), ...members],
    hasLead: Boolean(lead),
    hiringManagers: lead ? [] : await whoIs(and(whoCan("candidate.manage"), not(whoCan("role.view_all")))),
    admins: lead ? [] : await whoIs(whoCan("role.view_all")),
  };
}

export type AlertRole = { roleId: string; title: string; lead: boolean; on: boolean };

export type AlertSettings = {
  /** The person's own switch for every role. */
  enabled: boolean;
  /** Epic 16 story 7: emails when someone mentions them in a note. */
  mentions: boolean;
  /** Roles still hiring that the person leads or is on. */
  roles: AlertRole[];
};

export async function alertSettingsTx(tx: Tx, userId: string): Promise<AlertSettings> {
  const [me] = await tx.select({ enabled: user.applicantAlerts, mentions: user.mentionEmails }).from(user).where(eq(user.id, userId));
  const rows = await tx
    .select({
      roleId: schema.role.id,
      title: schema.role.title,
      lead: sql<boolean>`${schema.role.hiringLeadId} is not distinct from ${userId}`,
      asked: schema.roleTeamMember.newApplicantAlerts,
    })
    .from(schema.role)
    .leftJoin(schema.roleTeamMember, and(eq(schema.roleTeamMember.roleId, schema.role.id), eq(schema.roleTeamMember.userId, userId)))
    .where(and(notInArray(schema.role.status, ["filled", "closed"]), or(eq(schema.role.hiringLeadId, userId), eq(schema.roleTeamMember.userId, userId))))
    .orderBy(asc(schema.role.title), asc(schema.role.id));
  return {
    enabled: me?.enabled ?? true,
    mentions: me?.mentions ?? true,
    roles: rows.map((r) => ({ roleId: r.roleId, title: r.title, lead: r.lead, on: r.lead || r.asked === true })),
  };
}

/** True when it changed. */
export async function setAllAlertsTx(tx: Tx, userId: string, enabled: boolean): Promise<boolean> {
  const changed = await tx
    .update(user)
    .set({ applicantAlerts: enabled, updatedAt: new Date() })
    .where(and(eq(user.id, userId), eq(user.applicantAlerts, !enabled)))
    .returning({ id: user.id });
  return changed.length > 0;
}

/** True when it changed. */
export async function setMentionEmailsTx(tx: Tx, userId: string, enabled: boolean): Promise<boolean> {
  const changed = await tx
    .update(user)
    .set({ mentionEmails: enabled, updatedAt: new Date() })
    .where(and(eq(user.id, userId), eq(user.mentionEmails, !enabled)))
    .returning({ id: user.id });
  return changed.length > 0;
}

/** True when it changed; false also for someone who isn't a team member of the role. */
export async function setRoleAlertsTx(tx: Tx, userId: string, roleId: string, on: boolean): Promise<boolean> {
  const changed = await tx
    .update(schema.roleTeamMember)
    .set({ newApplicantAlerts: on })
    .where(and(eq(schema.roleTeamMember.roleId, roleId), eq(schema.roleTeamMember.userId, userId), eq(schema.roleTeamMember.newApplicantAlerts, !on)))
    .returning({ userId: schema.roleTeamMember.userId });
  return changed.length > 0;
}
