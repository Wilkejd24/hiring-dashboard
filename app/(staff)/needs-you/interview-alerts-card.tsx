import Link from "@/app/ui/link";
import { Card } from "@/app/ui/card";
import { link } from "@/app/ui/styles";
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
    <div data-testid="interview-alerts">
      {/* Housekeeping, so one slim row each and no card header. */}
      <Card bodyClassName="p-0">
        <ul className="divide-y divide-divider" aria-label="Calendar and invites">
          {alerts.reconnectNeeded ? (
            <li className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-5 py-1 text-sm max-[759px]:px-4" data-testid="calendar-reconnect-alert">
              <span className="font-semibold">Calendar needs reconnecting</span>
              <Link href="/settings/calendar" className={`${link} inline-flex min-h-11 items-center text-[13px]`}>
                Open calendar settings
              </Link>
            </li>
          ) : null}
          {alerts.changes.length > 0 ? (
            <li>
              <ul className="divide-y divide-divider" data-testid="interview-changes">
                {alerts.changes.map((c) => {
                  const what = c.change === "email_fallback" ? "Booked by email invite: Google didn't respond" : c.change === "moved" && c.startsAt ? `Moved to ${formatChurchWhen(c.startsAt)}` : c.change === "moved" ? "Moved" : "Cancelled in Google";
                  return (
                    <li key={c.interviewId} className="flex flex-wrap items-center justify-between gap-x-3 px-5 py-1 text-sm max-[759px]:px-4" data-testid="interview-change">
                      <span className="min-w-0 py-1">
                        <Link href={`/roles/${c.roleId}/applications/${c.applicationId}`} className="font-semibold text-text no-underline hover:underline">
                          {c.name}
                        </Link>{" "}
                        <span className="text-text-muted">· {c.roleTitle} ·</span> <span data-testid="interview-change-what">{what}</span>
                      </span>
                      <span className="ml-auto flex items-center gap-2">
                        {c.change === "email_fallback" ? null : (
                          <Link href={`/roles/${c.roleId}/applications/${c.applicationId}?open=message`} className={`${link} inline-flex min-h-11 items-center text-[13px]`} data-testid="interview-change-tell">
                            Tell {firstName(c.name)}
                          </Link>
                        )}
                        <DismissAlertButton interviewId={c.interviewId} label={`for ${c.name}`} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            </li>
          ) : null}
        </ul>
      </Card>
    </div>
  );
}
