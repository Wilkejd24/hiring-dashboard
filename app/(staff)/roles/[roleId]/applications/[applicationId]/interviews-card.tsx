import { phoneLine } from "@/data/comms/interview-emails/event-words";
import { Chip } from "@/components/display/chip";
import { Card } from "@/components/display/card";
import type { InterviewsView } from "@/data/access/interviews";
import type { InterviewItem } from "@/data/hiring/interview-list";
import { formatChurchWhen } from "@/data/hiring/slots";
import { InterviewerAnswers } from "./interviewer-answers";
import { OfferedActions, type OfferedActionsContext } from "@/components/candidate/offered-actions";
import { Scorecards } from "./scorecards";
import type { ScorecardView } from "@/data/access/scorecards";
import { InterviewRowActions } from "./interview-row-actions";

const STATUS: Record<string, { label: string; variant: "info" | "neutral" | "warning" | "success" }> = {
  scheduled: { label: "Scheduled", variant: "info" },
  held: { label: "Held", variant: "neutral" },
  offered: { label: "Times offered", variant: "warning" },
  requested: { label: "Time requested", variant: "warning" },
  cancelled: { label: "Cancelled", variant: "neutral" },
};

function OfferedDetails({ item }: { item: InterviewItem }) {
  const o = item.offer!;
  return (
    <div className="flex flex-col gap-1 text-sm" data-testid="offered-details">
      {o.requested ? (
        <div className="font-semibold" data-testid="requested-time">
          {o.requested.passed ? (
            <p className="m-0 text-warning-text" data-testid="requested-passed">
              Requested time has passed ({formatChurchWhen(o.requested.startsAt)})
            </p>
          ) : (
            <p className="m-0">
              {o.requested.backupRound ? "Asking about the backup" : "Requested"}: {formatChurchWhen(o.requested.startsAt)}.{" "}
              {o.requested.group ? "It books when everyone has confirmed." : "Nothing is booked until you confirm."}
            </p>
          )}
          {o.requested.backup ? (
            <p className="m-0" data-testid="backup-time">
              Backup: {formatChurchWhen(o.requested.backup.startsAt)}
              {o.requested.backup.passed ? " (passed)" : ""}
            </p>
          ) : null}
        </div>
      ) : null}
      {o.requested ? null : o.mode === "open" ? (
        <p className="m-0">Any open time over the next {o.windowDays} days. {item.lengthMinutes} minutes.</p>
      ) : o.allPassed ? (
        <p className="m-0 font-semibold text-warning-text" data-testid="all-offered-passed">
          All offered times have passed
        </p>
      ) : (
        <ul className="m-0 list-none p-0">
          {o.slots.map((s) => (
            <li key={s.at.toISOString()} className={s.passed ? "text-text-muted line-through" : undefined}>
              {formatChurchWhen(s.at)}
            </li>
          ))}
        </ul>
      )}
      {o.noneWorkAt ? (
        <p className="m-0 flex flex-wrap items-center gap-2" data-testid="none-work-note">
          <Chip variant="warning">Times don&apos;t work</Chip>
          {o.noneWorkNote ? <span className="whitespace-pre-wrap break-words">&ldquo;{o.noneWorkNote}&rdquo;</span> : null}
        </p>
      ) : null}
    </div>
  );
}

function whereOf(i: InterviewItem) {
  switch (i.placeKind) {
    case "meet":
      return i.meetUrl ? (
        <a href={i.meetUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline underline-offset-4">
          Google Meet link
        </a>
      ) : (
        <span>Google Meet · Meet link coming</span>
      );
    case "phone":
      return <span>{phoneLine(i.place)}</span>;
    case "video":
      return i.place ? (
        <a href={i.place} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline underline-offset-4">
          Video link
        </a>
      ) : null;
    default:
      return <span>{i.place}</span>;
  }
}

/**
 * Epic 14, story 14.2 (E14-REQ-18): the application's interviews: title, when
 * (church time), where, who, how it was invited and its status. Shown to users
 * with `candidate.view` once the application has an interview.
 */
export function InterviewsCard({ view, offerActions = null, scorecards = {} }: { view: InterviewsView; offerActions?: OfferedActionsContext | null; scorecards?: Record<string, ScorecardView> }) {
  if (view.items.length === 0) return null;
  return (
    <Card title="Interviews" count={view.items.length} data-testid="interviews-card">
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {view.items.map((i) => {
          const status = STATUS[i.held ? "held" : i.status];
          return (
            <li key={i.id} className="flex flex-col gap-1 border-b border-divider pb-3 last:border-b-0 last:pb-0" data-testid="interview-row">
              <div className="flex flex-wrap items-center gap-2">
                <p className="m-0 text-base font-semibold">{i.typeName ? `${i.title} · ${i.typeName}, ${i.lengthMinutes} min` : `${i.title} · ${i.lengthMinutes} min`}</p>
                <Chip variant={status.variant} data-testid="interview-status">
                  {status.label}
                </Chip>
                {i.via ? <Chip variant="neutral">{i.via === "google" ? "Google Calendar" : "Email invite"}</Chip> : null}
              </div>
              {i.startsAt ? <p className="m-0 text-sm">{formatChurchWhen(i.startsAt)}</p> : null}
              {i.offer ? <OfferedDetails item={i} /> : null}
              {i.offer?.requested?.group ? <InterviewerAnswers interviewId={i.id} people={i.offer.requested.group} canSchedule={Boolean(view.canManage)} passed={i.offer.requested.passed} replaceWith={view.replaceWith ?? []} /> : null}
              {i.offer && offerActions ? (
                <OfferedActions
                  interviewId={i.id}
                  title={i.title}
                  context={offerActions}
                  requested={
                    i.offer.requested
                      ? {
                          passed: i.offer.requested.passed,
                          // With two or more, Confirm is only the retry after everyone has answered; the backup is asked, not chosen.
                          hideConfirm: Boolean(i.offer.requested.group?.some((p) => p.answer !== "confirmed")),
                          backup: !i.offer.requested.group && Boolean(i.offer.requested.backup && !i.offer.requested.backup.passed),
                        }
                      : null
                  }
                />
              ) : null}
              <p className="m-0 text-sm">{whereOf(i)}</p>
              {i.interviewers.length > 0 ? <p className="m-0 text-sm text-text-muted">With {i.interviewers.join(", ")}</p> : null}
              {i.interviewerNote ? (
                <p className="m-0 whitespace-pre-wrap break-words text-sm" data-testid="interviewer-note">
                  <span className="font-semibold">For interviewers:</span> {i.interviewerNote}
                </p>
              ) : null}
              {scorecards[i.id] ? <Scorecards interviewId={i.id} view={scorecards[i.id]} /> : null}
              {i.status === "cancelled" && i.googleChange === "cancelled" && !i.cancelledByName ? (
                <p className="m-0 text-xs text-text-muted" data-testid="cancelled-in-google">
                  Cancelled in Google Calendar
                </p>
              ) : null}
              {view.canManage && view.applicationId && i.status === "scheduled" && !i.held && i.startsAt ? (
                <InterviewRowActions
                  applicationId={view.applicationId ?? ""}
                  when={formatChurchWhen(i.startsAt)}
                  reconnect={i.via === "google" && Boolean(view.reconnectNeeded)}
                  canChange={!view.hasOutcome && !(i.via === "google" && view.calendarDisconnected)}
                  outcomePrompt={Boolean(view.hasOutcome) && !i.started}
                  edit={{
                    id: i.id,
                    title: i.title,
                    startsAt: i.startsAt,
                    lengthMinutes: i.lengthMinutes,
                    placeKind: i.placeKind,
                    place: i.place,
                    note: i.note,
                    interviewerNote: i.interviewerNote,
                    interviewerIds: i.interviewerIds,
                    lockedInterviewerId: i.lockedInterviewerId,
                    via: i.via ?? "ics",
                  }}
                />
              ) : null}
              {i.via === "google" && view.calendarDisconnected ? (
                <p className="m-0 text-xs text-text-muted" data-testid="calendar-disconnected-note">
                  Calendar disconnected: changes won&apos;t reach Google
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
