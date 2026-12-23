import { Suspense } from "react";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { getToday, type TodayData } from "@/src/access/today";
import { churchDate } from "@/src/core/church-date";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import type { StaffSession } from "@/src/identity/session";
import { CHURCH_TIME_ZONE } from "../format";
import { Refused } from "../refused";
import { TodaySkeleton } from "../skeletons";
import { TodayView } from "../today/today-view";

export const dynamic = "force-dynamic";

/**
 * Story 18.1: the staff home is Today, for everyone who may view candidates; each sees only their own. Story 19.1:
 * anyone else gets the greeting and the date, and nothing is read for them.
 */
export default async function StaffHome() {
  const staff = await requireStaffSession();
  if (!can(staff.appRole, "candidate.view")) return <PlainHome name={staff.name} />;
  return (
    <Suspense fallback={<TodaySkeleton />}>
      <TodayScreen staff={staff} />
    </Suspense>
  );
}

/** E10-REQ-0301: "Good morning, <first name>" by the hour in church time. */
function greeting(name: string, now: Date): string {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, hour: "numeric", hourCycle: "h23" }).format(now));
  const part = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  const first = name.trim().split(/\s+/)[0];
  return first ? `Good ${part}, ${first}` : `Good ${part}`;
}

const longDate = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, weekday: "long", month: "long", day: "numeric" });

/** "1 interview today, 3 people waiting on you". */
function summary(data: TodayData): string {
  const people = data.waiting.filter((r) => r.person).length;
  const other = data.waiting.length - people;
  return [
    data.today.length === 0 ? null : data.today.length === 1 ? "1 interview today" : `${data.today.length} interviews today`,
    people === 0 ? null : people === 1 ? "1 person waiting on you" : `${people} people waiting on you`,
    other === 0 || people > 0 ? null : other === 1 ? "1 thing waiting on you" : `${other} things waiting on you`,
  ]
    .filter(Boolean)
    .join(", ");
}

function PlainHome({ name }: { name: string }) {
  const now = new Date();
  return (
    <section className="flex flex-col gap-7" data-testid="home">
      <header className="flex flex-col gap-1">
        <h1 data-testid="today-greeting">{greeting(name, now)}</h1>
        <p className="text-sm text-text-muted">{longDate.format(now)}</p>
      </header>
      <p className="text-base">Nothing needs you right now.</p>
    </section>
  );
}

async function TodayScreen({ staff }: { staff: StaffSession }) {
  const now = new Date();
  let data: TodayData;
  try {
    data = await getToday(actorFromSession(staff), now);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  const words = summary(data);
  return (
    <section className="flex flex-col gap-7" data-testid="today" data-date={churchDate(now)}>
      <header className="flex flex-col gap-1">
        <h1 data-testid="today-greeting">{greeting(staff.name, now)}</h1>
        <p className="text-sm text-text-muted" data-testid="today-summary">
          {longDate.format(now)}
          {words ? ` · ${words}` : ""}
        </p>
      </header>
      <TodayView data={data} />
    </section>
  );
}
