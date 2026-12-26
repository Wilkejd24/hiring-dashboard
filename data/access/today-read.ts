/** Home's full read of Today, inside the caller's transaction. */

import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { CurrentVotes } from "@/data/hiring/vote-model";
import { reviewHref } from "@/data/hiring/review-queue";
import { lastContactByApplicationTx } from "@/data/comms/contacts";
import { notForwardedTx } from "@/data/comms/inbound";
import { churchDate } from "@/data/core/church-date";
import { document } from "@/data/core/schema";
import { listApplicationsByRoleTx, type ApplicationListItem } from "@/data/hiring/application-list";
import { votesByApplicationTx } from "@/data/hiring/committee-votes";
import { interviewAlertsTx } from "@/data/hiring/interview-alerts";
import { calendarStateTx } from "./interviews";
import { myInterviewAsksTx } from "./interview-my-asks";
import { unseenMentionsTx } from "@/data/hiring/mentions";
import { interviewsThisWeekTx, type InterviewThisWeek } from "@/data/hiring/interviews-this-week";
import { jobPostsNeedsYouTx } from "@/data/hiring/job-post-reminders";
import { notesToWriteTx } from "@/data/hiring/notes-to-write";
import { onboardingNeedsYouTx } from "@/data/hiring/onboarding-needs-you";
import { listRolesTx } from "@/data/hiring/role-list";
import { unreadQuickWordsTx } from "@/data/hiring/quick-word";
import { myScorecardAsksTx } from "@/data/hiring/scorecards";
import { applicationDocument } from "@/data/hiring/schema";
import { currentStagesTx, interviewerNamesTx, latestRepliesTx, laterRecordsTx, messageTroubleTimesTx, myRoleIdsTx, timeInterviewsTx } from "@/data/hiring/today";
import { can } from "@/data/identity/permissions";
import { needsYouReasonsTx, type NeedsYouCollected } from "./needs-you";
import { canSee, roleScopeTx } from "./role-limit";
import { type UserActor } from "./index";
import type { ReadTogether, Tx } from "@/data/platform/db";
import { DAY_MS } from "./today-words";
import { todayLines, followUps } from "./today-lines";
import type { TodayData, TodayInterview } from "./today-shapes";
import { firstNameOrAll } from "@/data/core/first-name";

export async function todayTx(tx: Tx, a: UserActor, read: ReadTogether, now: Date): Promise<TodayData> {
  // What does not depend on anything else is read at once (`read`).
  const manages = can(a, "candidate.manage");
  const runsOnboarding = manages && can(a, "onboarding.manage");
  const sends = can(a, "message.send");
  const moves = can(a, "application.move");
  const scope = await roleScopeTx(tx, a);
  const sees = (x: { roleId: string; applicationId?: string | null }) => canSee(scope, x.roleId, x.applicationId);
  const roles = (await listRolesTx(tx)).filter((r) => r.status !== "draft" && canSee(scope, r.id));
  const roleIds = roles.map((r) => r.id);
  const roleById = new Map(roles.map((r) => [r.id, r]));
  const today = churchDate(now);
  const open = roles.filter((r) => r.status === "open" || r.status === "on_hold");
  const [applicationsByRole, mine, votes, myAsks, scorecardAsks, noteAsks, mentions, alerts, onboardingAsks, quickWords, postAsks, lost, records, weekAll, stages] = await read(
    (on) => listApplicationsByRoleTx(on, roleIds),
    (on) => myRoleIdsTx(on, a.userId),
    (on) => (manages ? votesByApplicationTx(on, roleIds) : new Map<string, CurrentVotes>()),
    (on) => myInterviewAsksTx(on, a.userId, now),
    (on) => myScorecardAsksTx(on, a.userId, now),
    (on) => (can(a, "note.write_own") ? notesToWriteTx(on, a.userId, now, { interviewOnly: true }) : []),
    (on) => unseenMentionsTx(on, a.userId),
    (on) => (manages ? interviewAlertsTx(on) : null),
    (on) => (runsOnboarding ? onboardingNeedsYouTx(on, a.userId, today) : []),
    (on) => (runsOnboarding ? unreadQuickWordsTx(on) : []),
    (on) => (can(a, "role.manage") ? jobPostsNeedsYouTx(on, today) : []),
    (on) => (manages ? notForwardedTx(on, now) : 0),
    (on) => laterRecordsTx(on, a.userId, now),
    (on) => interviewsThisWeekTx(on, a.userId, manages, now, new Date(now.getTime() - DAY_MS)),
    (on) => currentStagesTx(on, open.map((r) => r.id)),
  );
  open.sort((x, y) => Number(mine.has(y.id)) - Number(mine.has(x.id)));
  const applications = [...applicationsByRole.values()].flat();
  const appById = new Map<string, ApplicationListItem & { roleId: string }>();
  for (const [roleId, list] of applicationsByRole) for (const x of list) appById.set(x.id, { ...x, roleId });

  // The role page's rules (Needs you), for those who act on candidates.
  const lastContact = manages ? await lastContactByApplicationTx(tx, applications.map((x) => x.id), now) : new Map();
  const collected: NeedsYouCollected = {};
  const reasons = manages ? await needsYouReasonsTx(tx, roleIds, applications, lastContact, votes, now, collected, read) : new Map();

  const asks = myAsks.filter(sees);
  const followUp = followUps(reasons, asks);
  const [timed, replies, trouble, calendar] = await read(
    (on) => timeInterviewsTx(on, followUp.timedIds),
    (on) => latestRepliesTx(on, followUp.replyIds),
    (on) => messageTroubleTimesTx(on, followUp.troubleIds),
    (on) => (followUp.requested ? calendarStateTx(on) : null),
  );
  const { inputs, waiting, newByRole, quiet, extras, left, todays } = todayLines({
    userId: a.userId, now, manages, sends, moves, scope, roleById, mine, reasons, appById, collected, votes, asks, timed, replies, trouble, calendar, alerts,
    scorecardAsks, noteAsks, mentions, quickWords, onboardingAsks, postAsks, lost, records, weekAll,
  });
  const [names, documents] = await read(
    (on) => interviewerNamesTx(on, left.map((i) => i.interviewId)),
    (on) =>
      todays.length
        ? on
            .select({ applicationId: applicationDocument.applicationId, id: document.id, fileName: document.fileName, mediaType: document.mediaType, sizeBytes: document.sizeBytes })
            .from(applicationDocument)
            .innerJoin(document, eq(document.id, applicationDocument.documentId))
            .where(and(inArray(applicationDocument.applicationId, todays.map((i) => i.applicationId)), isNull(document.removedAt)))
            .orderBy(asc(document.uploadedAt), asc(document.id))
        : [],
  );
  const interview = (i: InterviewThisWeek): TodayInterview => {
    const on = names.filter((n) => n.interviewId === i.interviewId);
    return {
      ...i,
      withNames: [...(on.some((n) => n.userId === a.userId) ? ["you"] : []), ...on.filter((n) => n.userId !== a.userId).map((n) => firstNameOrAll(n.name))],
      documents: documents.filter((d) => d.applicationId === i.applicationId).map((d) => ({ id: d.id, fileName: d.fileName, mediaType: d.mediaType, sizeBytes: d.sizeBytes })),
    };
  };

  const weekAgo = now.getTime() - 7 * DAY_MS;
  const waitingOn = new Set(inputs.flatMap((i) => (i.person ? [i.person.applicationId] : [])));
  const order = new Map(open.map((r, i) => [r.id, i]));
  return {
    today: todays.map(interview),
    later: left.filter((i) => churchDate(i.startsAt) !== today).map(interview),
    waiting,
    newByRole: [...newByRole]
      .map(([roleId, rows]) => ({ roleId, title: roleById.get(roleId)!.title, count: rows.length, href: reviewHref(roleId, rows) }))
      .sort((x, y) => (order.get(x.roleId) ?? 0) - (order.get(y.roleId) ?? 0)),
    quiet: quiet
      .filter((id) => !waitingOn.has(id))
      .map((id) => appById.get(id)!)
      .sort((x, y) => (order.get(x.roleId) ?? 0) - (order.get(y.roleId) ?? 0) || x.createdAt.getTime() - y.createdAt.getTime())
      .map((x) => ({ applicationId: x.id, name: x.name, roleTitle: roleById.get(x.roleId)!.title, hasEmail: x.hasEmail })),
    extras,
    roles: open.map((r) => {
      const list = applicationsByRole.get(r.id) ?? [];
      const counts = new Map(r.stageCounts.map((s) => [s.stageId, s]));
      const current = stages.get(r.id) ?? [];
      // The role's current stages in order, then any removed stage that still holds someone.
      const columns = [
        ...current.map((s) => ({ id: s.id, name: s.name, count: counts.get(s.id)?.count ?? 0 })),
        ...r.stageCounts.filter((s) => !current.some((c) => c.id === s.stageId)).map((s) => ({ id: s.stageId, name: s.name, count: s.count })),
      ];
      return { roleId: r.id, title: r.title, onHold: r.status === "on_hold", active: r.activeCount, newThisWeek: list.filter((x) => x.createdAt.getTime() > weekAgo).length, stages: columns };
    }),
    canMessage: sends,
  };
}
