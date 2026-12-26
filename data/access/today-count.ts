/** The menu's number beside Today: only the reads that decide whether a row exists. */

import type { CurrentVotes } from "@/data/hiring/vote-model";
import { churchDate } from "@/data/core/church-date";
import { listApplicationStatesTx } from "@/data/hiring/application-list";
import { votesByApplicationTx } from "@/data/hiring/committee-votes";
import { interviewAlertsTx } from "@/data/hiring/interview-alerts";
import { myInterviewAsksTx } from "./interview-my-asks";
import { unseenMentionsTx } from "@/data/hiring/mentions";
import { interviewsThisWeekTx } from "@/data/hiring/interviews-this-week";
import { jobPostsNeedsYouTx } from "@/data/hiring/job-post-reminders";
import { notesToWriteTx } from "@/data/hiring/notes-to-write";
import { onboardingNeedsYouTx } from "@/data/hiring/onboarding-needs-you";
import { listRoleStatesTx } from "@/data/hiring/role-list";
import { unreadQuickWordsTx } from "@/data/hiring/quick-word";
import { myScorecardAsksTx } from "@/data/hiring/scorecards";
import { latestReplyTimesTx, laterRecordsTx, messageTroubleTimesTx, timeInterviewsTx } from "@/data/hiring/today";
import { can } from "@/data/identity/permissions";
import { needsYouReasonsTx, type NeedsYouCollected } from "./needs-you";
import { canSee, roleScopeTx } from "./role-limit";
import { type UserActor } from "./index";
import type { ReadTogether, Tx } from "@/data/platform/db";
import { needsYouTotal } from "@/data/hiring/needs-you-total";
import { DAY_MS } from "./today-words";
import { todayLines, followUps, type Reasons } from "./today-lines";

/**
 * How many rows "Needs you today" has (story 19.8), without Home's full read: no role counts, stages, last contact,
 * documents, interviewer names or reply text. It reads what decides whether a row exists and hands it to the same
 * `todayLines`. Its statements take their turn on one connection.
 */
export async function countTodayTx(tx: Tx, a: UserActor, read: ReadTogether, now: Date): Promise<number> {
  const manages = can(a, "candidate.manage");
  const runsOnboarding = manages && can(a, "onboarding.manage");
  const scope = await roleScopeTx(tx, a);
  const sees = (x: { roleId: string; applicationId?: string | null }) => canSee(scope, x.roleId, x.applicationId);
  const roles = (await listRoleStatesTx(tx)).filter((r) => r.status !== "draft" && canSee(scope, r.id));
  const roleIds = roles.map((r) => r.id);
  const today = churchDate(now);
  const [applications, votes, myAsks, scorecardAsks, noteAsks, mentions, alerts, onboardingAsks, quickWords, postAsks, records, weekAll] = await read(
    (on) => listApplicationStatesTx(on, roleIds),
    (on) => (manages ? votesByApplicationTx(on, roleIds) : new Map<string, CurrentVotes>()),
    (on) => myInterviewAsksTx(on, a.userId, now),
    (on) => myScorecardAsksTx(on, a.userId, now),
    (on) => (can(a, "note.write_own") ? notesToWriteTx(on, a.userId, now, { interviewOnly: true }) : []),
    (on) => unseenMentionsTx(on, a.userId),
    (on) => (manages ? interviewAlertsTx(on) : null),
    (on) => (runsOnboarding ? onboardingNeedsYouTx(on, a.userId, today) : []),
    (on) => (runsOnboarding ? unreadQuickWordsTx(on) : []),
    (on) => (can(a, "role.manage") ? jobPostsNeedsYouTx(on, today) : []),
    (on) => laterRecordsTx(on, a.userId, now),
    (on) => interviewsThisWeekTx(on, a.userId, manages, now, new Date(now.getTime() - DAY_MS)),
  );
  const collected: NeedsYouCollected = {};
  // Last contact is left out: it only makes "quiet" people, who are not counted.
  const reasons: Reasons = manages ? await needsYouReasonsTx(tx, roleIds, applications, new Map(), votes, now, collected, read) : new Map();
  const asks = myAsks.filter(sees);
  const followUp = followUps(reasons, asks);
  const [timed, replies, trouble] = await read(
    (on) => timeInterviewsTx(on, followUp.timedIds),
    (on) => latestReplyTimesTx(on, followUp.replyIds),
    (on) => messageTroubleTimesTx(on, followUp.troubleIds),
  );
  const { todays, waiting, newByRole } = todayLines({
    userId: a.userId, now, manages, sends: false, moves: false, scope, roleById: new Map(roles.map((r) => [r.id, r])), mine: new Set(), reasons,
    appById: new Map(applications.map((x) => [x.id, { ...x, name: "", stage: { stageId: "", name: "", removed: false }, hasEmail: false }])),
    collected, votes, asks, timed, replies, trouble, calendar: null, alerts, scorecardAsks, noteAsks, mentions, quickWords, onboardingAsks, postAsks, lost: 0, records, weekAll,
  });
  return needsYouTotal({ today: todays, waiting, newByRole: [...newByRole] });
}
