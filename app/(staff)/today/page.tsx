import { actorFromSession, isAccessRefused } from "@/data/access";
import { getToday, type TodayData } from "@/data/access/today";
import { needsYouTotal } from "@/data/hiring/needs-you-total";
import { TodayNumber } from "@/components/menu/menu-counts";
import { churchDate } from "@/data/core/church-date";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";
import type { StaffSession } from "@/data/identity/session";
import { greeting, longDate } from "@/components/formatting/greeting";
import { Refused } from "@/components/display/refused";
import { TodayView } from "./today-view";

export const dynamic = "force-dynamic";

/**
 * Story 18.1: Today, for everyone who may view candidates; each sees only their own. Story 19.2 moved it from `/`,
 * which is now the portal home.
 */
export default async function TodayPage() {
  const staff = await requireStaffSession();
  if (!can(staff, "candidate.view")) return <Refused />;
  // Story 19.12: no stand-in. The page before stays up until this one is ready.
  return <TodayScreen staff={staff} />;
}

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
      <TodayNumber count={needsYouTotal(data)} drawn={{}} />
      <TodayView data={data} />
    </section>
  );
}
