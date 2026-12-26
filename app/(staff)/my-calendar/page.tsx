import type { Metadata } from "next";
import { Card } from "@/components/display/card";
import { Chip } from "@/components/display/chip";
import { button } from "@/components/controls/styles";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getOwnCalendar, isOwnCalendarNotice, OWN_CALENDAR_NOTICES, type OwnCalendar } from "@/data/access/staff-calendar";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { disconnectOwnCalendarAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Your calendar" };

/** Epic 15, story 15.1 (E15-REQ-02): the one-time connect for someone the church connection can't read. */
export default async function MyCalendarPage({ searchParams }: { searchParams: Promise<{ notice?: string | string[] }> }) {
  const actor = actorFromSession(await requireStaffSession());
  let own: OwnCalendar;
  try {
    own = await getOwnCalendar(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  const { configured, connection } = own;
  const raw = (await searchParams).notice;
  const code = Array.isArray(raw) ? raw[0] : raw;
  const notice = isOwnCalendarNotice(code) ? OWN_CALENDAR_NOTICES[code] : null;
  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1>Your calendar</h1>
        <p className="max-w-[60ch] text-base">
          Interview times are only suggested when every interviewer is free. Connect your calendar if the dashboard says it can&apos;t read it. It sees only when you are busy or free, never what your events are.
        </p>
      </div>
      {notice ? (
        <p role={notice.tone === "danger" ? "alert" : "status"} data-testid="own-calendar-notice" className="max-w-[60ch] text-base font-semibold">
          {notice.text}
        </p>
      ) : null}
      <Card title="Google Calendar" data-testid="own-calendar">
        <div className="flex flex-col items-start gap-3">
          {!connection ? <Chip variant="neutral">Not connected</Chip> : connection.status === "connected" ? <Chip variant="success">Connected</Chip> : <Chip variant="warning">Reconnect needed</Chip>}
          {connection ? (
            <p className="text-base" data-testid="own-calendar-status">
              Connected as <b>{connection.googleEmail}</b>.
            </p>
          ) : null}
          {!configured ? <p className="text-base">Google Calendar isn&apos;t set up for this app yet.</p> : null}
          <div className="flex flex-wrap gap-3">
            {configured && connection?.status !== "connected" ? (
              <form method="post" action="/my-calendar/connect">
                <button type="submit" className={button({ variant: "primary" })}>
                  {connection ? "Reconnect" : "Connect my calendar"}
                </button>
              </form>
            ) : null}
            {connection ? (
              <form action={disconnectOwnCalendarAction}>
                <button type="submit" className={button({ variant: "secondary" })}>
                  Disconnect
                </button>
              </form>
            ) : null}
          </div>
        </div>
      </Card>
    </section>
  );
}
