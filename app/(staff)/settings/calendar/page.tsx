import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { Chip } from "@/app/ui/chip";
import { Card } from "@/app/ui/card";
import { button } from "@/app/ui/styles";
import { CALENDAR_NOTICES, getCalendarPage, isCalendarNotice, type CalendarPage } from "@/src/access/calendar";
import { CHURCH_TIME_ZONE } from "@/src/core/church-date";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../refused";
import { SavedMessage } from "../../roles/ui";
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
  const raw = (await searchParams).notice;
  const code = Array.isArray(raw) ? raw[0] : raw;
  const notice = isCalendarNotice(code) ? CALENDAR_NOTICES[code] : null;

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1>Calendar</h1>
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
      <Card title="Scheduling settings">
        <SettingsForm initial={page.settings} />
      </Card>
      <SavedMessage />
    </section>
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
