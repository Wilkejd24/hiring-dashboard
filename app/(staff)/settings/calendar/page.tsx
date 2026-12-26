import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { Chip } from "@/components/display/chip";
import { Card } from "@/components/display/card";
import { button } from "@/components/controls/styles";
import { CALENDAR_NOTICES, isCalendarNotice } from "@/data/access/calendar-notices";
import { getCalendarPage, type CalendarPage } from "@/data/access/calendar";
import { getTeamCalendars, type TeamCalendar } from "@/data/access/staff-calendar";
import { CHURCH_TIME_ZONE } from "@/data/core/church-date";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { DisconnectButton } from "./disconnect-button";
import { SettingsForm } from "./settings-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Calendar · Settings" };

const dateFormat = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, dateStyle: "medium" });

/**
 * Epic 14, story 14.1 (E14-REQ-01, 05..08): connect the church Google Calendar
 * and set the scheduling rules. `role.manage` only; anyone else sees Not
 * allowed and the refusal is recorded. Without the Google secrets the tab says
 * so and everything else keeps working (the settings still save).
 */
export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ notice?: string | string[] }> }) {
  const actor = actorFromSession(await requireStaffSession());
  let page: CalendarPage;
  try {
    page = await getCalendarPage(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  const team = await getTeamCalendars(actor);
  const raw = (await searchParams).notice;
  const code = Array.isArray(raw) ? raw[0] : raw;
  const notice = isCalendarNotice(code) ? CALENDAR_NOTICES[code] : null;

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h2 className="m-0">Calendar</h2>
        <p className="max-w-[60ch] text-base">Connect the church Google Calendar so interviews can be offered at times you are free, then set the hours and lengths they follow.</p>
      </div>
      {notice ? (
        <p
          role={notice.tone === "danger" ? "alert" : "status"}
          data-testid="calendar-notice"
          className={`max-w-[60ch] rounded-(--radius-lg) border px-4 py-3 text-base ${
            notice.tone === "danger" ? "border-danger-text/20 bg-danger-bg text-danger-text" : notice.tone === "success" ? "border-success-text/20 bg-success-bg text-success-text" : "border-info-text/20 bg-info-bg text-info-text"
          }`}
        >
          {notice.text}
        </p>
      ) : null}
      <Card title="Google Calendar" data-testid="calendar-connection">
        <ConnectionStatus page={page} />
      </Card>
      {team ? (
        <Card title="Interviewers' calendars" data-testid="team-calendars">
          <TeamCalendars team={team} />
        </Card>
      ) : null}
      <Card title="Scheduling settings">
        <SettingsForm initial={page.settings} />
      </Card>
      <SavedMessage />
    </section>
  );
}

const READ_BY = { owner: "The church connection", church: "Shared in the church", own: "Connected by them" } as const;

function TeamCalendars({ team }: { team: TeamCalendar[] }) {
  return (
    <div className="flex flex-col gap-3">
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {team.map((person) => (
          <li key={person.id} className="flex flex-wrap items-center justify-between gap-2" data-testid="team-calendar">
            <span className="font-semibold">{person.name}</span>
            <span className="flex items-center gap-2 text-sm text-text-muted">
              {person.by ? READ_BY[person.by] : null}
              {person.status === "read" ? <Chip variant="success">Can be read</Chip> : <Chip variant="warning">Can&apos;t be read</Chip>}
            </span>
          </li>
        ))}
      </ul>
      {team.some((p) => p.status === "unreadable") ? (
        <p className="max-w-[60ch] text-base">
          Someone whose calendar can&apos;t be read can connect it once: ask them to sign in and open <a href="/my-calendar">Your calendar</a> (add /my-calendar to the dashboard&apos;s address). Until then, no times are suggested for interviews they are on.
        </p>
      ) : null}
    </div>
  );
}

function ConnectForm({ label }: { label: string }) {
  return (
    <form method="post" action="/settings/calendar/connect">
      <button type="submit" className={button({ variant: "primary" })}>
        {label}
      </button>
    </form>
  );
}

function ConnectionStatus({ page }: { page: CalendarPage }) {
  const { connection, configured } = page;
  if (!connection) {
    if (!configured) {
      return (
        <div className="flex flex-col items-start gap-3">
          <Chip variant="neutral">Not set up yet</Chip>
          <p className="max-w-[60ch] text-base">Google Calendar isn&apos;t set up for this app yet. Interviews can still be sent as email invites. An admin needs to finish the Google setup before the calendar can be connected.</p>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-start gap-3">
        <Chip variant="neutral">Not connected</Chip>
        <p className="max-w-[60ch] text-base">Connect the Google account whose calendar interviews should go on. Only free and busy times and the interviews the app makes are used.</p>
        <ConnectForm label="Connect Google Calendar" />
      </div>
    );
  }
  const since = dateFormat.format(connection.connectedAt);
  return (
    <div className="flex flex-col items-start gap-3">
      {connection.status === "connected" ? <Chip variant="success">Connected</Chip> : <Chip variant="warning">Reconnect needed</Chip>}
      {!configured ? <p className="max-w-[60ch] text-sm text-warning-text">Google Calendar isn&apos;t set up for this app right now, so the connection can&apos;t be used. An admin needs to restore the Google settings.</p> : null}
      <p className="max-w-[60ch] text-base" data-testid="calendar-status">
        {connection.status === "connected" ? (
          <>
            Connected as <b>{connection.googleEmail}</b> by {connection.connectedByName} since {since}.
          </>
        ) : (
          <>
            Google stopped accepting the connection to <b>{connection.googleEmail}</b>. New interviews go out as email invites until you reconnect.
          </>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {connection.status === "reconnect_needed" && configured ? <ConnectForm label="Reconnect" /> : null}
        {connection.canDisconnect ? <DisconnectButton /> : null}
      </div>
    </div>
  );
}
