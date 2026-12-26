import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { CurrentVotes } from "@/src/hiring/vote-model";
import { reviewHref } from "@/src/hiring/review-queue";
import { lastContactByApplicationTx } from "@/src/comms/contacts";
import { notForwardedTx } from "@/src/comms/inbound";
import { churchDate, CHURCH_TIME_ZONE } from "@/src/core/church-date";
import { document } from "@/src/core/schema";
import { archiveStateTx } from "@/src/hiring/archive";
import { listApplicationsByRoleTx, listApplicationStatesTx, type ApplicationListItem } from "@/src/hiring/application-list";
import { votesByApplicationTx } from "@/src/hiring/committee-votes";
import { interviewAlertsTx, type InterviewAlerts } from "@/src/hiring/interview-alerts";
import { calendarStateTx } from "./interviews";
import { myInterviewAsksTx } from "./interview-my-asks";
import { unseenMentionsTx, type MentionItem } from "@/src/hiring/mentions";
import { interviewsThisWeekTx, type InterviewThisWeek } from "@/src/hiring/interviews-this-week"; import { jobPostsNeedsYouTx, type JobPostReminder } from "@/src/hiring/job-post-reminders"; import { notesToWriteTx, type NoteToWrite } from "@/src/hiring/notes-to-write"; import { onboardingNeedsYouTx, type OnboardingNeedsYou } from "@/src/hiring/onboarding-needs-you";
import { getApplicationTx } from "@/src/hiring/application-detail";
import { listRoleStatesTx, listRolesTx } from "@/src/hiring/role-list";
import { unreadQuickWordsTx, type UnreadQuickWord } from "@/src/hiring/quick-word";
import { QUICK_WORD_QUESTIONS } from "@/src/hiring/quick-word-model";
import { myScorecardAsksTx, type ScorecardAsk } from "@/src/hiring/scorecards";
import { applicationDocument } from "@/src/hiring/schema";
import { stageLabelText, type StageLabel } from "@/src/hiring/setup-definition";
import { formatChurchClock, formatChurchWhen } from "@/src/hiring/slots";
import {
  currentStagesTx,
  interviewerNamesTx,
  latestRepliesTx,
  latestReplyTimesTx,
  laterRecordsTx,
  messageTroubleTimesTx,
  myRoleIdsTx,
  setLaterTx,
  timeInterviewsTx,
  todayKinds,
  todayRows,
  undoLaterTx,
  visibleInputs,
  type LaterRecord,
  type RowInput,
  type TimeInterview,
  type TodayKind,
  type TodayRow,
} from "@/src/hiring/today";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { can } from "@/src/identity/permissions";
import { z } from "zod";
import { needsYouReasonsTx, type NeedsYouCollected } from "./needs-you";
import { canSee, roleScopeTx, staffWhoSeeRoleTx, type RoleScope } from "./role-limit";
import { withAccess, withCountAccess, type Actor, type UserActor } from "./index";
import type { ReadTogether, Tx } from "@/src/platform/db";
import { needsYouTotal } from "@/src/hiring/needs-you-total";
import { hiringResult } from "./roles";

/**
 * Today (story 18.1), the staff home, through the data access layer. One read,
 * one transaction, one `today.listed` event with counts only: every list is
 * read for all roles at once, never once per person or role. What a viewer may
 * not see or do is left out here, not in the page. Nothing here writes to a
 * candidate; a GET never confirms, books or declines anything.
 */

export type { TodayRow };

export type TodayDocument = { id: string; fileName: string; mediaType: string; sizeBytes: number };

export type TodayInterview = InterviewThisWeek & {
  /** Everyone on it, "you" first. */
  withNames: string[];
  documents: TodayDocument[];
};

export type TodayRole = {
  roleId: string;
  title: string;
  onHold: boolean;
  active: number;
  newThisWeek: number;
  stages: { id: string; name: string; count: number }[];
};

export type TodayData = {
  today: TodayInterview[];
  later: TodayInterview[];
  waiting: TodayRow[];
  /** New applicants (first stage, no rating or note), one line per role. */
  /** `href` opens Review on the role's first new applicant. */
  newByRole: { roleId: string; title: string; count: number; href: string }[];
  /** Not contacted for 14 days or more, and nothing else waiting on them. */
  quiet: { applicationId: string; name: string; roleTitle: string; hasEmail: boolean }[];
  extras: { key: string; sentence: string; detail: string; href: string; label: string }[];
  roles: TodayRole[];
  canMessage: boolean;
};

const DAY_MS = 86_400_000;
/** More people than this not told in one open role are one line, sent together from the role's batch page. */
const NOT_TOLD_EACH = 3;

const dateWords = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, month: "short", day: "numeric" });
const weekdayWord = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, weekday: "long" });

/** "today at 2:00 PM", "Thursday at 2:00 PM", or with the date when a week or more off. */
function whenWords(at: Date, now: Date): string {
  const day = churchDate(at);
  if (day === churchDate(now)) return `today at ${formatChurchClock(at)}`;
  if (day === churchDate(new Date(now.getTime() + DAY_MS))) return `tomorrow at ${formatChurchClock(at)}`;
  const ahead = at.getTime() - now.getTime();
  if (ahead > 0 && ahead < 6 * DAY_MS) return `${weekdayWord.format(at)} at ${formatChurchClock(at)}`;
  return formatChurchWhen(at);
}

function ago(at: Date, now: Date): string {
  const days = Math.round((Date.parse(churchDate(now)) - Date.parse(churchDate(at))) / DAY_MS);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

/** A calendar date (`YYYY-MM-DD`) as "Dec 19"; noon UTC is that day in church time. */
const formatDay = (date: string) => dateWords.format(new Date(`${date}T12:00:00Z`));
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
const DECIDED = { declined: "was declined but hasn’t been told", withdrew: "withdrew and hasn’t had a reply", hired: "was hired but hasn’t been sent the decision" } as const;

export async function getToday(actor: Actor | null, now: Date = new Date()): Promise<TodayData> {
  return withAccess(
    actor,
    {
      permission: "candidate.view",
      action: "today.listed",
      record: { type: "role" },
      details: (r) => ({ waitingCount: r.waiting.length, interviewCount: r.today.length + r.later.length, newCount: r.newByRole.reduce((n, x) => n + x.count, 0), quietCount: r.quiet.length, roleCount: r.roles.length }),
    },
    (tx, a, read) => todayTx(tx, a, read, now),
  );
}

/** The menu's number beside Today: the rows "Needs you today" has on Home. */
export function countTodayForMenu(actor: Actor | null, now: Date = new Date()): Promise<number> {
  return withCountAccess(actor, { permission: "candidate.view", action: "today.menu_counted", record: { type: "role" } }, (tx, a, read) => countTodayTx(tx, a, read, now));
}

/** What the follow-up reads are about, from the reasons and the interview answers asked of the viewer. */
function followUps(reasons: Reasons, asks: MyAsks) {
  const has = (key: string) => [...reasons].filter(([, rs]) => rs.some((r) => r.key === key)).map(([id]) => id);
  return {
    timedIds: [...new Set([...has("time_requested"), ...has("times_dont_work"), ...has("time_not_picked"), ...asks.map((x) => x.applicationId)])],
    replyIds: has("new_reply"),
    troubleIds: [...new Set([...has("message_bounced"), ...has("message_held")])],
    requested: has("time_requested").length > 0,
  };
}

type Reasons = Map<string, { key: string }[]>;
type MyAsks = Awaited<ReturnType<typeof myInterviewAsksTx>>;

type LineFacts<A extends { roleId: string; name: string; stage: StageLabel; hasEmail: boolean }> = {
  userId: string;
  now: Date;
  manages: boolean;
  sends: boolean;
  moves: boolean;
  scope: RoleScope;
  roleById: Map<string, { title: string; status: string }>;
  mine: Set<string>;
  reasons: Reasons;
  appById: Map<string, A>;
  collected: NeedsYouCollected;
  votes: Map<string, CurrentVotes>;
  asks: MyAsks;
  timed: TimeInterview[];
  replies: Map<string, { at: Date; snippet: string }>;
  trouble: Map<string, { bounced: Date | null; held: Date | null }>;
  calendar: Awaited<ReturnType<typeof calendarStateTx>> | null;
  alerts: InterviewAlerts | null;
  scorecardAsks: ScorecardAsk[];
  noteAsks: NoteToWrite[];
  mentions: MentionItem[];
  quickWords: UnreadQuickWord[];
  onboardingAsks: OnboardingNeedsYou[];
  postAsks: JobPostReminder[];
  lost: number;
  records: LaterRecord[];
  weekAll: InterviewThisWeek[];
};

/**
 * What "Needs you today" holds, from facts already read. Home and the menu's number (story 19.8) both come from here,
 * so a rule is written once: Home passes what it shows, the count passes empty words and only what decides a row.
 */
function todayLines<A extends { roleId: string; name: string; stage: StageLabel; hasEmail: boolean }>(f: LineFacts<A>) {
  const { now, manages, sends, moves, scope, roleById, mine, reasons, appById, collected, votes, asks, timed, replies, trouble, calendar, alerts } = f;
  const { scorecardAsks, noteAsks, mentions, quickWords, onboardingAsks, postAsks, lost, records, weekAll } = f;
  const a = { userId: f.userId };
  const sees = (x: { roleId: string; applicationId?: string | null }) => canSee(scope, x.roleId, x.applicationId);
  const today = churchDate(now);
  const inputs: RowInput[] = [];
  const person = (applicationId: string, roleId: string, name: string) => ({ person: { applicationId, roleId, name }, mine: mine.has(roleId), subjectId: applicationId });
  const href = (roleId: string, applicationId: string, query = "") => `/roles/${roleId}/applications/${applicationId}${query}`;
  const newByRole = new Map<string, A[]>();
  const quiet: string[] = [];
  const notTold = new Map<string, string[]>();

  for (const [id, rs] of reasons) {
    const app = appById.get(id)!;
    const role = roleById.get(app.roleId)!;
    const ended = role.status === "filled" || role.status === "closed";
    const facts = collected.facts!.get(id)!;
    const base = person(id, app.roleId, app.name);
    const at = (query = "") => href(app.roleId, id, query);
    const stageText = stageLabelText(app.stage);
    const times = timed.filter((t) => t.applicationId === id);
    for (const { key } of rs) {
      // A Filled or Closed role keeps only its not-told line, a held message and an unopened reply.
      if (ended && key !== "not_told" && key !== "message_held" && key !== "new_reply") continue;
      if (key === "new") newByRole.set(app.roleId, [...(newByRole.get(app.roleId) ?? []), app]);
      else if (key === "no_reply") quiet.push(id);
      else if (key === "not_told") notTold.set(app.roleId, [...(notTold.get(app.roleId) ?? []), id]);
      else if (key === "time_requested") {
        for (const t of times.filter((x) => x.status === "requested")) {
          // Their own answer is asked for on its own line.
          if (asks.some((x) => x.interviewId === t.interviewId) || !t.requestedStartsAt) continue;
          const passed = t.requestedStartsAt.getTime() <= now.getTime();
          const owner = calendar?.connected ? calendar.ownerId : null;
          const group = new Set([...t.interviewerIds, ...(owner ? [owner] : [])]).size > 1;
          const other = { act: "offer_times", interviewId: t.interviewId, title: t.title, label: passed ? "Offer other times" : "Doesn’t work" } as const;
          inputs.push({
            ...base,
            kind: "time_requested",
            since: t.requestedAt,
            sentence: `${app.name} asked to meet ${whenWords(t.requestedStartsAt, now)}`,
            detail: [t.typeName ?? t.title, role.title, passed ? "that time has passed" : group ? "books when everyone has confirmed" : null].filter(Boolean).join(" · "),
            actions: !sends ? [{ act: "link", label: "See the request", href: at() }] : passed ? [other] : group ? [{ act: "link", label: "See answers", href: at() }, other] : [other, { act: "confirm", interviewId: t.interviewId }],
          });
        }
      } else if (key === "times_dont_work" || key === "time_not_picked") {
        const none = key === "times_dont_work";
        const t = times.find((x) => x.status === "offered" && Boolean(x.noneWorkAt) === none);
        if (!t) continue;
        inputs.push({
          ...base,
          kind: key,
          since: none ? t.noneWorkAt : t.offeredAt,
          sentence: none ? `None of the times work for ${app.name}` : `${app.name} hasn’t picked a time`,
          detail: [t.typeName ?? t.title, role.title, t.offeredAt ? `offered ${ago(t.offeredAt, now)}` : null].filter(Boolean).join(" · "),
          actions: sends ? [{ act: "offer_times", interviewId: t.interviewId, title: t.title, label: none ? "Offer other times" : "Offer new times" }] : [{ act: "link", label: "See the interview", href: at() }],
        });
      } else if (key === "new_reply") {
        const reply = replies.get(id);
        inputs.push({ ...base, kind: "new_reply", since: reply?.at ?? null, sentence: `${app.name} sent a reply`, detail: reply ? `“${reply.snippet}”` : role.title, actions: [{ act: "link", label: sends ? "Read and reply" : "Read it", href: at("?tab=activity") }] });
      } else if (key === "message_held") {
        inputs.push({ ...base, kind: "message_held", since: trouble.get(id)?.held ?? null, sentence: `A message to ${app.name} was held and not sent`, detail: role.title, actions: [{ act: "link", label: "See the message", href: at("?tab=activity") }] });
      } else if (key === "message_bounced") {
        inputs.push({ ...base, kind: "message_bounced", since: trouble.get(id)?.bounced ?? null, sentence: `Your message to ${app.name} bounced`, detail: `${role.title} · check the email address`, actions: [{ act: "link", label: "Check the address", href: at("?open=edit") }] });
      } else if (key === "step_returned") {
        inputs.push({ ...base, kind: "step_returned", since: facts.lastStepCompletedAt, sentence: `${app.name} sent back a step`, detail: `${role.title} · ${stageText}`, actions: [{ act: "link", label: "Read it", href: at("?tab=overview") }] });
      } else if (key === "vote_waiting") {
        const v = votes.get(id);
        const approved = v?.consistory?.outcome === "approved";
        const vote = approved ? v.consistory : v?.committee;
        const decidedOn = vote ? formatDay(vote.decidedOn) : "";
        const reason = `${approved ? "Consistory vote: Approved" : "Committee vote: Recommended"} (${decidedOn}).`;
        const act = approved ? ({ act: "hire", stageText, reason } as const) : facts.offeredStage ? ({ act: "move", stage: facts.offeredStage, stageText, reason } as const) : null;
        inputs.push({
          ...base,
          kind: "vote_waiting",
          since: vote ? new Date(`${vote.decidedOn}T00:00:00Z`) : null,
          sentence: approved ? `The consistory approved ${app.name}` : `The committee recommended ${app.name}`,
          detail: `${role.title} · ${approved ? "hire not recorded" : "not moved to the consistory vote yet"}`,
          actions: moves && act ? [act] : [{ act: "link", label: "Open profile", href: at() }],
        });
      }
    }
  }

  for (const [roleId, ids] of notTold) {
    const role = roleById.get(roleId)!;
    const ended = role.status === "filled" || role.status === "closed";
    if (ended || ids.length > NOT_TOLD_EACH) {
      const latest = Math.max(...ids.map((id) => collected.decisions!.get(id)?.decidedAt?.getTime() ?? 0));
      inputs.push({
        person: null,
        mine: mine.has(roleId),
        subjectId: roleId,
        kind: "not_told",
        since: latest ? new Date(latest) : null,
        sentence: ids.length === 1 ? `1 person for ${role.title} hasn’t been told the decision` : `${ids.length} people for ${role.title} haven’t been told the decision`,
        detail: ids.slice(0, 3).map((id) => appById.get(id)!.name).join(", ") + (ids.length > 3 ? ` and ${ids.length - 3} more` : ""),
        actions: [{ act: "link", label: "Send messages", href: `/roles/${roleId}/decisions` }],
      });
      continue;
    }
    for (const id of ids) {
      const app = appById.get(id)!;
      const decision = collected.decisions!.get(id)!;
      inputs.push({
        ...person(id, roleId, app.name),
        kind: "not_told",
        since: decision.decidedAt,
        sentence: `${app.name} ${DECIDED[decision.outcome]}`,
        detail: [role.title, decision.decidedAt ? `${decision.outcome} ${ago(decision.decidedAt, now)}` : null].filter(Boolean).join(" · "),
        actions: sends && app.hasEmail ? [{ act: "message", label: "Send message", decision: decision.outcome }] : [{ act: "link", label: "Open profile", href: href(roleId, id) }],
      });
    }
  }

  for (const x of asks) {
    const t = timed.find((i) => i.interviewId === x.interviewId);
    inputs.push({
      ...person(x.applicationId, x.roleId, x.candidateName),
      kind: "answer_needed",
      since: t?.requestedAt ?? null,
      sentence: `Can you make ${x.candidateName}’s interview ${t?.requestedStartsAt ? whenWords(t.requestedStartsAt, now) : x.when}?`,
      detail: [x.backupRound ? "Backup time" : null, `${x.lengthMinutes} minutes`, x.roleTitle].filter(Boolean).join(" · "),
      actions: [{ act: "answer", interviewId: x.interviewId }],
    });
  }

  if (alerts) {
    for (const c of alerts.changes.filter(sees)) {
      const what = c.change === "email_fallback" ? "was booked by email invite: Google didn’t respond" : c.change === "moved" ? `was moved in Google Calendar${c.startsAt ? ` to ${whenWords(c.startsAt, now)}` : ""}` : "was cancelled in Google Calendar";
      inputs.push({
        ...person(c.applicationId, c.roleId, c.name),
        kind: "calendar_change",
        since: c.at,
        sentence: `${c.name}’s interview ${what}`,
        detail: c.roleTitle,
        actions: [...(c.change !== "email_fallback" && sends ? [{ act: "message", label: `Tell ${firstName(c.name)}`, decision: null } as const] : []), { act: "dismiss", interviewId: c.interviewId }],
      });
    }
    if (alerts.reconnectNeeded) {
      inputs.push({ person: null, mine: false, subjectId: a.userId, kind: "calendar_reconnect", since: null, sentence: "Your calendar needs reconnecting", detail: "Interviews can’t be checked or booked until then", actions: [{ act: "link", label: "Open calendar settings", href: "/settings/calendar" }] });
    }
  }

  for (const s of scorecardAsks.filter(sees)) {
    inputs.push({ ...person(s.applicationId, s.roleId, s.candidateName), kind: "scorecard_owed", since: s.startsAt, sentence: `Fill in your scorecard for ${s.candidateName}`, detail: `${s.roleTitle} · interviewed ${ago(s.startsAt, now)}`, actions: [{ act: "link", label: "Fill it in", href: href(s.roleId, s.applicationId, "?tab=overview") }] });
  }
  for (const n of noteAsks.filter(sees)) {
    inputs.push({ ...person(n.applicationId, n.roleId, n.name), kind: "note_owed", since: n.interviewEndedAt, sentence: `Add your note on ${n.name}`, detail: `${n.roleTitle}${n.interviewEndedAt ? ` · interviewed ${ago(n.interviewEndedAt, now)}` : ""}`, actions: [{ act: "note" }] });
  }
  // Several mentions about one candidate are one line, the newest (they come newest first).
  const mentioned = new Set<string>();
  for (const m of mentions.filter(sees)) {
    if (mentioned.has(m.applicationId)) continue;
    mentioned.add(m.applicationId);
    inputs.push({ ...person(m.applicationId, m.roleId, m.candidateName), kind: "mention", since: m.createdAt, sentence: `${m.authorName} mentioned you about ${m.candidateName}`, detail: m.roleTitle, actions: [{ act: "link", label: "Read it", href: href(m.roleId, m.applicationId, `?tab=activity&note=${m.noteId}`), prefetch: false }] });
  }

  // Story 20.4: a new hire answered. The question is named, never the answer.
  // Not `sees`: an invitation to interview in a limited role doesn't show the answer, so it gets no line about it.
  for (const q of quickWords.filter((x) => canSee(scope, x.roleId))) {
    inputs.push({ ...person(q.applicationId, q.roleId, q.name), kind: "quick_word", since: q.answeredAt, sentence: `${q.name} answered: ${QUICK_WORD_QUESTIONS[q.question]}`, detail: q.roleTitle, actions: [{ act: "link", label: "Read it", href: `/onboarding/${q.applicationId}` }] });
  }

  const extras: TodayData["extras"] = [];
  if (manages) {
    for (const o of onboardingAsks.filter(sees)) {
      const open = `/onboarding/${o.applicationId}`;
      const due = o.dueThisWeek === 0 ? "no tasks due this week" : o.dueThisWeek === 1 ? "1 task due this week" : `${o.dueThisWeek} tasks due this week`;
      const starts = `${o.started ? "started" : "starts"} ${formatDay(o.startDate)}`;
      if (o.mine > 0) inputs.push({ ...person(o.applicationId, o.roleId, o.name), kind: "task_due", since: null, sentence: `An onboarding task for ${o.name} is due`, detail: `${o.roleTitle} · ${starts} · ${due}`, actions: [{ act: "link", label: "Open onboarding", href: open }] });
      else extras.push({ key: `onboarding:${o.applicationId}`, sentence: `${o.name} ${starts}`, detail: `${o.roleTitle} onboarding · ${due}`, href: open, label: "Open onboarding" });
    }
  }
  for (const p of postAsks.filter((x) => canSee(scope, x.roleId))) {
    const boards = `/roles/${p.roleId}/boards`;
    if (p.kind === "take_down") inputs.push({ person: null, mine: mine.has(p.roleId), subjectId: p.postId, kind: "post_take_down", since: null, sentence: `Take down the ${p.boardName} post for ${p.roleTitle}`, detail: "The role isn’t taking applications", actions: [{ act: "link", label: "Open boards", href: boards }] });
    else extras.push({ key: `post:${p.postId}`, sentence: `The ${p.boardName} post for ${p.roleTitle} ends ${formatDay(p.endsOn!)}`, detail: "Job post", href: boards, label: "Open boards" });
  }

  if (manages) {
    if (lost > 0) extras.push({ key: "not-forwarded", sentence: `${lost === 1 ? "1 email" : `${lost} emails`} to the dashboard’s address ${lost === 1 ? "was" : "were"} not forwarded`, detail: `In the last 7 days. The email service keeps ${lost === 1 ? "it" : "them"} for 30 days: in Resend, open Emails, then Receiving.`, href: "", label: "" });
  }

  const waiting = todayRows(visibleInputs(inputs, records, now));

  // Interviews: what's left of today, then the rest of the coming week.
  const week = weekAll.filter(sees);
  const left = week.filter((i) => i.startsAt.getTime() + i.lengthMinutes * 60_000 > now.getTime());
  const todays = left.filter((i) => churchDate(i.startsAt) === today);
  return { inputs, waiting, newByRole, quiet, extras, left, todays };
}

/**
 * How many rows "Needs you today" has (story 19.8), without Home's full read: no role counts, stages, last contact,
 * documents, interviewer names or reply text. It reads what decides whether a row exists and hands it to the same
 * `todayLines`. Its statements take their turn on one connection.
 */
async function countTodayTx(tx: Tx, a: UserActor, read: ReadTogether, now: Date): Promise<number> {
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

async function todayTx(tx: Tx, a: UserActor, read: ReadTogether, now: Date): Promise<TodayData> {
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
      withNames: [...(on.some((n) => n.userId === a.userId) ? ["you"] : []), ...on.filter((n) => n.userId !== a.userId).map((n) => firstName(n.name))],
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

const laterSchema = z.object({ subject: z.enum(["application", "role", "job_board_post", "user"]), id: z.uuid(), kinds: z.array(z.enum(todayKinds)).min(1).max(todayKinds.length) });
export type LaterInput = z.input<typeof laterSchema>;

/** "Later" and its Undo, for this user only. The record type puts it under the role limit like any other read of that candidate. */
export async function setLater(actor: Actor | null, raw: LaterInput, undo: boolean, now: Date = new Date()): Promise<ActionResult<{ done: true }>> {
  const parsed = laterSchema.safeParse(raw);
  if (!parsed.success) return fail("invalid_input", "That item isn’t there any more.");
  const { subject, id } = parsed.data;
  // A row can hold two lines of one kind (two interviews moved); each kind is recorded once.
  const kinds = [...new Set(parsed.data.kinds)];
  try {
    const done = await withAccess<{ done: true } | null>(
      actor,
      { permission: "candidate.view", action: undo ? "today.later_undone" : "today.later_set", record: { type: subject, id }, details: { kinds: kinds as TodayKind[] } },
      async (tx, a) => {
        if (subject === "user" && id !== a.userId) return null;
        if (undo) await undoLaterTx(tx, a.userId, id, kinds);
        else await setLaterTx(tx, a.userId, id, subject === "application" ? id : null, kinds, now);
        return { done: true };
      },
    );
    return done ? ok(done) : fail("not_found", "That item isn’t there any more.");
  } catch (error) {
    return hiringResult(error);
  }
}

export type TodayContact = { name: string; email: string; phone: string; source: string; mentionable: { userId: string; name: string }[] };

/**
 * What a dialog opened from Today needs about one candidate, read only when it
 * is opened. It does not count as opening the profile (no first-opened mark).
 */
export async function getTodayContact(actor: Actor | null, applicationId: string): Promise<TodayContact | null> {
  if (!z.uuid().safeParse(applicationId).success) return null;
  return withAccess<TodayContact | null>(
    actor,
    { permission: "candidate.view", action: "today.dialog_opened", record: { type: "application", id: applicationId }, details: {} },
    async (tx, a) => {
      const app = await getApplicationTx(tx, applicationId);
      if (!app || (await archiveStateTx(tx, app.person.id))) return null;
      const contact = can(a, "candidate.manage");
      return {
        name: app.person.name,
        email: contact ? (app.person.email ?? "") : "",
        phone: contact ? (app.person.phone ?? "") : "",
        source: contact ? (app.source ?? "") : "",
        mentionable: (await staffWhoSeeRoleTx(tx, app.role.id)).filter((p) => p.userId !== a.userId),
      };
    },
  );
}
