/** The committee links, interviews and calendar a deactivated person leaves behind. */

import { and, asc, eq, isNull, ne, or, sql } from "drizzle-orm";
import { person } from "@/data/core/schema";
import { notArchivedSql } from "@/data/hiring/archive";
import { acceptsCandidates } from "@/data/hiring/model";
import * as s from "@/data/hiring/schema";
import type { Tx } from "@/data/platform/db";
import { withAccess, type Actor } from "./index";
import { canSee, roleScopeTx, type Viewer } from "./role-limit";
import { departedTx } from "./leaving-departed";
import { isId } from "./receipts-hand-in-access";

export type Leaving = {
  links: { id: string; roleId: string; roleTitle: string; label: string }[];
  /** Active links on limited roles the reader can't see. */
  hiddenLinks: number;
  interviews: { id: string; roleId: string; applicationId: string; candidate: string; roleTitle: string; startsAt: Date | null }[];
  hiddenInterviews: number;
  calendar: boolean;
};

/** Active links on roles where they are on the hiring team, or that they made. */
export async function leftLinksTx(tx: Tx, viewer: Viewer, userId: string) {
  const rows = await tx
    .select({ id: s.shareLink.id, roleId: s.shareLink.roleId, label: s.shareLink.label, roleTitle: s.role.title, status: s.role.status })
    .from(s.shareLink)
    .innerJoin(s.role, eq(s.role.id, s.shareLink.roleId))
    .where(
      and(
        isNull(s.shareLink.revokedAt),
        or(
          eq(s.shareLink.createdBy, userId),
          eq(s.role.hiringLeadId, userId),
          sql`exists (select 1 from ${s.roleTeamMember} where ${s.roleTeamMember.roleId} = ${s.role.id} and ${s.roleTeamMember.userId} = ${userId})`,
        ),
      ),
    )
    .orderBy(asc(s.role.title), asc(s.shareLink.createdAt));
  const scope = await roleScopeTx(tx, viewer);
  const live = rows.filter((r) => acceptsCandidates(r.status));
  const links = live.filter((r) => canSee(scope, r.roleId)).map(({ id, roleId, roleTitle, label }) => ({ id, roleId, roleTitle, label }));
  return { links, hiddenLinks: live.length - links.length };
}

/** Upcoming interviews they are on: ahead, or still waiting for a time. */
export async function leftInterviewsTx(tx: Tx, viewer: Viewer, userId: string, now: Date) {
  const rows = await tx
    .select({
      id: s.interview.id,
      status: s.interview.status,
      startsAt: s.interview.startsAt,
      lengthMinutes: s.interview.lengthMinutes,
      applicationId: s.application.id,
      roleId: s.application.roleId,
      candidate: person.name,
      roleTitle: s.role.title,
    })
    .from(s.interview)
    .innerJoin(s.interviewInterviewer, eq(s.interviewInterviewer.interviewId, s.interview.id))
    .innerJoin(s.application, eq(s.application.id, s.interview.applicationId))
    .innerJoin(person, eq(person.id, s.application.personId))
    .innerJoin(s.role, eq(s.role.id, s.application.roleId))
    .where(and(eq(s.interviewInterviewer.userId, userId), ne(s.interview.status, "cancelled"), notArchivedSql))
    .orderBy(sql`${s.interview.startsAt} asc nulls last`, asc(s.interview.id));
  const ahead = rows.filter((r) => r.status !== "scheduled" || (r.startsAt !== null && r.startsAt.getTime() + r.lengthMinutes * 60_000 > now.getTime()));
  const scope = await roleScopeTx(tx, viewer);
  const interviews = ahead
    .filter((r) => canSee(scope, r.roleId, r.applicationId))
    .map((r) => ({ id: r.id, roleId: r.roleId, applicationId: r.applicationId, candidate: r.candidate, roleTitle: r.roleTitle, startsAt: r.status === "scheduled" ? r.startsAt : null }));
  return { interviews, hiddenInterviews: ahead.length - interviews.length };
}

/** Null for someone active or unknown. */
export async function getLeaving(actor: Actor | null, userId: string, now: Date = new Date()): Promise<Leaving | null> {
  return withAccess<Leaving | null>(
    actor,
    {
      permission: "user.manage",
      action: "user.leaving_viewed",
      record: { type: "user", id: userId },
      details: (r) => ({ links: r.links.length + r.hiddenLinks, interviews: r.interviews.length + r.hiddenInterviews }),
    },
    async (tx, a) => {
      if (!isId(userId) || !(await departedTx(tx, userId))) return null;
      const [calendar] = await tx.select({ id: s.calendarConnection.id }).from(s.calendarConnection).where(eq(s.calendarConnection.connectedBy, userId)).limit(1);
      return { ...(await leftLinksTx(tx, a, userId)), ...(await leftInterviewsTx(tx, a, userId, now)), calendar: !!calendar };
    },
  );
}
