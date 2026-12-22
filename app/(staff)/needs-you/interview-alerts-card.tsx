import Link from "@/app/ui/link";
import { Card } from "@/app/ui/card";
import { button, link } from "@/app/ui/styles";
import type { InterviewAlerts } from "@/src/access/interview-alerts";
import { formatChurchWhen } from "@/src/hiring/slots";
import { DismissAlertButton } from "./dismiss-alert-button";

/** True when Needs you has a calendar alert to show. */
export function hasInterviewAlerts(alerts: InterviewAlerts): boolean {
  return alerts.reconnectNeeded || alerts.changes.length > 0;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/**
 * Epic 14, story 14.4 (E14-REQ-31): "Calendar needs reconnecting" while the
 * connection needs it, and "Changed in Google Calendar" for each interview moved
 * or cancelled there. "Tell <first name>" opens the profile's message dialog.
 */
export function InterviewAlertsCard({ alerts }: { alerts: InterviewAlerts }) {
  if (!hasInterviewAlerts(alerts)) return null;
  return (
    <div className="flex flex-col gap-6" data-testid="interview-alerts">
      {alerts.reconnectNeeded ? (
        <Card bodyClassName="p-0" data-testid="calendar-reconnect-alert">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 max-[759px]:px-4">
            <span className="font-semibold">Calendar needs reconnecting</span>
            <Link href="/settings/calendar" className={button({ variant: "secondary", size: "sm" })}>
              Open calendar settings
            </Link>
          </div>
        </Card>
      ) : null}
      {alerts.changes.length > 0 ? (
        <Card title="Calendar and invites" count={alerts.changes.length} bodyClassName="p-0" data-testid="interview-changes">
          <ul className="divide-y divide-divider">
            {alerts.changes.map((c) => {
              const what = c.change === "email_fallback" ? "Booked by email invite: Google didn't respond" : c.change === "moved" && c.startsAt ? `Moved to ${formatChurchWhen(c.startsAt)}` : c.change === "moved" ? "Moved" : "Cancelled in Google";
              return (
                <li key={c.interviewId} className="flex flex-col gap-2 px-5 py-3 max-[759px]:px-4 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between" data-testid="interview-change">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <Link href={`/roles/${c.roleId}/applications/${c.applicationId}`} className="font-semibold text-text no-underline hover:underline">
                      {c.name}
                    </Link>
                    <span className="text-[13px] text-text-muted">{c.roleTitle}</span>
                    <span className="text-sm" data-testid="interview-change-what">
                      {what}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {c.change === "email_fallback" ? null : (
                      <Link href={`/roles/${c.roleId}/applications/${c.applicationId}?open=message`} className={`${link} inline-flex min-h-11 items-center text-[13px]`} data-testid="interview-change-tell">
                        Tell {firstName(c.name)}
                      </Link>
                    )}
                    <DismissAlertButton interviewId={c.interviewId} label={`for ${c.name}`} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
