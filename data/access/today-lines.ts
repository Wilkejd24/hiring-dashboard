/** The rows of Needs you today, built from facts already read. Home and the menu's number share it. */

import type { CurrentVotes } from "@/data/hiring/vote-model";
import { churchDate } from "@/data/core/church-date";
import { type InterviewAlerts } from "@/data/hiring/interview-alerts";
import { calendarStateTx } from "./interviews";
import { myInterviewAsksTx } from "./interview-my-asks";
import { type MentionItem } from "@/data/hiring/mentions";
import { type InterviewThisWeek } from "@/data/hiring/interviews-this-week";
import { type JobPostReminder } from "@/data/hiring/job-post-reminders";
import { type NoteToWrite } from "@/data/hiring/notes-to-write";
import { type OnboardingNeedsYou } from "@/data/hiring/onboarding-needs-you";
import { type UnreadQuickWord } from "@/data/hiring/quick-word";
import { QUICK_WORD_QUESTIONS } from "@/data/hiring/quick-word-model";
import { type ScorecardAsk } from "@/data/hiring/scorecards";
import { stageLabelText, type StageLabel } from "@/data/hiring/setup-definition";
import { todayRows, visibleInputs, type LaterRecord, type RowInput, type TimeInterview } from "@/data/hiring/today";
import { type NeedsYouCollected } from "./needs-you";
import { canSee, type RoleScope } from "./role-limit";
import { whenWords, ago, formatDay } from "./today-words";
import type { TodayData } from "./today-shapes";
import { firstNameOrAll } from "@/data/core/first-name";

/** More people than this not told in one open role are one line, sent together from the role's batch page. */
const NOT_TOLD_EACH = 3;
const DECIDED = { declined: "was declined but hasn’t been told", withdrew: "withdrew and hasn’t had a reply", hired: "was hired but hasn’t been sent the decision" } as const;

/** What the follow-up reads are about, from the reasons and the interview answers asked of the viewer. */
export function followUps(reasons: Reasons, asks: MyAsks) {
  const has = (key: string) => [...reasons].filter(([, rs]) => rs.some((r) => r.key === key)).map(([id]) => id);
  return {
    timedIds: [...new Set([...has("time_requested"), ...has("times_dont_work"), ...has("time_not_picked"), ...asks.map((x) => x.applicationId)])],
    replyIds: has("new_reply"),
    troubleIds: [...new Set([...has("message_bounced"), ...has("message_failed"), ...has("message_held")])],
    requested: has("time_requested").length > 0,
  };
}

export type Reasons = Map<string, { key: string }[]>;
export type MyAsks = Awaited<ReturnType<typeof myInterviewAsksTx>>;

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
  trouble: Map<string, { bounced: Date | null; held: Date | null; failed: Date | null }>;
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
export function todayLines<A extends { roleId: string; name: string; stage: StageLabel; hasEmail: boolean }>(f: LineFacts<A>) {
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
      // A Filled or Closed role keeps only its not-told line, a failed or held message and an unopened reply.
      if (ended && key !== "not_told" && key !== "message_failed" && key !== "message_held" && key !== "new_reply") continue;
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
      } else if (key === "message_failed") {
        inputs.push({ ...base, kind: "message_failed", since: trouble.get(id)?.failed ?? null, sentence: `A message to ${app.name} isn’t confirmed as sent`, detail: role.title, actions: [{ act: "link", label: "See the message", href: at("?tab=activity") }] });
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
        actions: sends && app.hasEmail && !decision.unconfirmed ? [{ act: "message", label: "Send message", decision: decision.outcome }] : [{ act: "link", label: "Open profile", href: href(roleId, id) }],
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
        actions: [...(c.change !== "email_fallback" && sends ? [{ act: "message", label: `Tell ${firstNameOrAll(c.name)}`, decision: null } as const] : []), { act: "dismiss", interviewId: c.interviewId }],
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
