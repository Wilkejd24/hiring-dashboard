import { Chip } from "@/app/ui/chip";
import { Card } from "@/app/ui/card";
import type { InterviewsView } from "@/src/access/interviews";
import type { InterviewItem } from "@/src/hiring/interviews";
import { formatChurchWhen } from "@/src/hiring/slots";
import { InterviewRowActions } from "./interview-row-actions";

const STATUS: Record<string, { label: string; variant: "info" | "neutral" | "warning" | "success" }> = {
  scheduled: { label: "Scheduled", variant: "info" },
  held: { label: "Held", variant: "neutral" },
  offered: { label: "Times offered", variant: "warning" },
  cancelled: { label: "Cancelled", variant: "neutral" },
};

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
      return <span>Phone: {i.place}</span>;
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
export function InterviewsCard({ view }: { view: InterviewsView }) {
  if (view.items.length === 0) return null;
  return (
    <Card title="Interviews" count={view.items.length} data-testid="interviews-card">
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {view.items.map((i) => {
          const status = STATUS[i.held ? "held" : i.status];
          return (
            <li key={i.id} className="flex flex-col gap-1 border-b border-divider pb-3 last:border-b-0 last:pb-0" data-testid="interview-row">
              <div className="flex flex-wrap items-center gap-2">
                <p className="m-0 text-base font-semibold">{i.typeName ? `${i.title} · ${i.typeName}` : i.title}</p>
                <Chip variant={status.variant} data-testid="interview-status">
                  {status.label}
                </Chip>
                {i.via ? <Chip variant="neutral">{i.via === "google" ? "Google Calendar" : "Email invite"}</Chip> : null}
              </div>
              {i.startsAt ? <p className="m-0 text-sm">{formatChurchWhen(i.startsAt)}</p> : null}
              <p className="m-0 text-sm">{whereOf(i)}</p>
              {i.interviewers.length > 0 ? <p className="m-0 text-sm text-text-muted">With {i.interviewers.join(", ")}</p> : null}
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
