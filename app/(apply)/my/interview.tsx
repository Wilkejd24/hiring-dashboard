import { phoneLine } from "@/data/comms/interview-emails/event-words";
import type { ApplicantInterview } from "@/data/access/applicant";
import { button } from "@/components/controls/styles";
import { CHURCH_TIME_ZONE } from "@/components/formatting/format";
import { InterviewLocalTime } from "./interview-local-time";

const day = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, weekday: "long", month: "long", day: "numeric", year: "numeric" });
const clock = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, hour: "numeric", minute: "2-digit" });

/** "Tuesday, March 9, 2027 at 2:00 PM Central Time" (D14-9: always church time first). */
export function churchTimeText(at: Date): string {
  return `${day.format(at)} at ${clock.format(at)} Central Time`;
}

/** E14-REQ-33: the map link of an in-person place. */
export function mapUrl(place: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
}

const linkClass = "inline-flex min-h-11 items-center break-all font-semibold text-accent underline underline-offset-4";

function Where({ i }: { i: ApplicantInterview }) {
  switch (i.placeKind) {
    case "meet":
      return i.meetUrl ? (
        <a href={i.meetUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
          Join with Google Meet<span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        <p className="m-0">Google Meet. The link will be in your calendar invite.</p>
      );
    case "video":
      return i.place ? (
        <a href={i.place} target="_blank" rel="noopener noreferrer" className={linkClass}>
          Join the video call<span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : null;
    case "phone":
      return i.place ? <p className="m-0 whitespace-pre-wrap break-words">{phoneLine(i.place)}</p> : null;
    default:
      return i.place ? (
        <p className="m-0 break-words">
          {i.place}{" "}
          <a href={mapUrl(i.place)} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline underline-offset-4">
            Map<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
      ) : null;
  }
}

/**
 * Epic 14, story 14.4 (E14-REQ-33): "Your interview" on `/my`, one block for each interview that is
 * Scheduled and not over, and each one cancelled in the last 7 days. Church time with "Central Time",
 * the local time too when the browser's zone differs, where, who, the note and "Add to calendar".
 */
export function ApplicantInterviews({ interviews }: { interviews: ApplicantInterview[] }) {
  if (interviews.length === 0) return null;
  return (
    <>
      {interviews.map((i) => {
        const cancelled = i.status === "cancelled";
        return (
          <section key={i.id} className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" aria-labelledby={`interview-${i.id}`} data-testid="applicant-interview">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id={`interview-${i.id}`} className="text-xl">
                Your interview
              </h2>
              {cancelled ? (
                <span className="whitespace-nowrap rounded-full bg-neutral-bg px-2.5 py-0.5 text-xs font-semibold text-neutral-text" data-testid="applicant-interview-status">
                  Cancelled
                </span>
              ) : null}
            </div>
            <div className="mt-2 flex flex-col gap-1">
              {i.typeName ? <p className="m-0 text-sm text-text-muted" data-testid="applicant-interview-type">{i.typeName} interview · {i.lengthMinutes} minutes</p> : null}
              <p className="m-0 break-words text-lg font-semibold">{i.title}</p>
              <p className={`m-0 tabular-nums ${cancelled ? "line-through" : ""}`} data-testid="applicant-interview-when">
                <time dateTime={i.startsAt.toISOString()}>{churchTimeText(i.startsAt)}</time>
              </p>
              {cancelled ? null : <InterviewLocalTime startsAt={i.startsAt.toISOString()} />}
              {cancelled ? null : (
                <p className="m-0 text-text-muted">
                  {i.lengthMinutes} minutes
                </p>
              )}
              {cancelled ? null : <Where i={i} />}
              {!cancelled && i.interviewers.length > 0 ? <p className="m-0">With {i.interviewers.join(", ")}</p> : null}
              {!cancelled && i.note ? <p className="m-0 whitespace-pre-wrap break-words">{i.note}</p> : null}
            </div>
            {cancelled ? (
              <p className="mt-3 text-sm text-text-muted">This interview was cancelled. We&apos;ll be in touch about what&apos;s next.</p>
            ) : (
              <a href={`/my/interview/${i.id}/ics`} className={`${button({ variant: "secondary" })} mt-3`} data-testid="applicant-interview-ics">
                Add to calendar<span className="sr-only"> ({i.title})</span>
              </a>
            )}
          </section>
        );
      })}
    </>
  );
}
