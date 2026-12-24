import type { Metadata } from "next";
import { Card } from "@/app/ui/card";
import { Chip, chipClass } from "@/app/ui/chip";
import { EmptyState } from "@/app/ui/empty-state";
import { Megaphone } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { getPlan } from "@/src/access/communications";
import { addDays, dayInWeek, longDay, shortDay, weekStart } from "@/src/communications/days";
import type { PlaceRule } from "@/src/communications/model";
import { Refused } from "../refused";
import { SavedMessage } from "../roles/ui";
import { AddButton } from "./add-button";
import { load, one } from "./load";
import { OverControls } from "./over-controls";
import { PlaceGlyph } from "./place-icon";
import { AskButton } from "./requests/ask-button";
import { RequestsWaiting } from "./requests-waiting";
import { moveOptions, spotsLine, type PlanRow } from "./week";
import { WeekNav } from "./week-nav";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "This week · Communications" };

/** Story 22.1, the first screen: what is going out this week, where, and who has it. */
export default async function ThisWeekPage({ searchParams }: { searchParams: Promise<{ week?: string | string[] }> }) {
  const asked = one((await searchParams).week);
  const found = await load((actor) => getPlan(actor, asked));
  if (!found) return <Refused />;
  const plan = found.data;
  const monday = plan.weeks[0];
  const thisWeek = weekStart(plan.today);
  const sunday = addDays(monday, 6);
  const title = monday === thisWeek ? "This week" : monday === addDays(thisWeek, 7) ? "Next week" : monday === addDays(thisWeek, -7) ? "Last week" : `Week of ${shortDay(monday)}`;
  const shown = plan.places.filter((p) => p.inUse || plan.rows.some((r) => r.placeId === p.id));

  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1>{title}</h1>
          <p className="text-sm font-semibold text-text-muted">
            {shortDay(monday)} to {longDay(sunday)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-[759px]:w-full max-[759px]:justify-between">
          <WeekNav
            earlier={`/communications?week=${addDays(monday, -7)}`}
            later={`/communications?week=${addDays(monday, 7)}`}
            home={monday === thisWeek ? null : "/communications"}
            earlierLabel="Previous week"
            laterLabel="Next week"
          />
          {plan.canManage ? <AddButton /> : <AskButton />}
        </div>
      </header>

      {/* Story 22.3. To move with To do once both are merged. */}
      {plan.canManage ? <RequestsWaiting /> : null}

      {plan.empty ? (
        <Card>
          <EmptyState
            icon={<Megaphone size={24} />}
            title="Nothing is on the plan yet"
            hint={plan.canManage ? "Add the first thing that needs to go out. Its places and dates fill in by themselves." : "Once something is added, you will see here what goes out and who has it."}
            action={plan.canManage ? <AddButton label="Add the first thing" /> : null}
          />
        </Card>
      ) : (
        // Columns, so a tall block leaves no gap beside it; the order still reads down the settings.
        <ul className="m-0 list-none gap-3 p-0 min-[760px]:columns-2 min-[1100px]:columns-3">
          {shown.map((place) => (
            <Block key={place.id} place={place} monday={monday} rows={plan.rows.filter((r) => r.placeId === place.id)} plan={plan} />
          ))}
        </ul>
      )}
      <SavedMessage />
    </section>
  );
}

/** One place this week: its day, its spots, what is in them, who has each and its state. */
function Block({ place, monday, rows, plan }: { place: PlaceRule; monday: string; rows: PlanRow[]; plan: Awaited<ReturnType<typeof getPlan>> }) {
  const spots = spotsLine(rows.length, place.spots);
  return (
    <li className={`mb-3 break-inside-avoid rounded-(--radius-lg) border bg-surface shadow-card ${spots.over ? "border-warning-text/40" : "border-border"}`} data-testid="place-block" data-place={place.name}>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3.5 py-2">
        <PlaceGlyph icon={place.icon} className="shrink-0 text-text-muted" />
        <h2 className="m-0 min-w-0 flex-1 basis-36 text-[15px]">
          {place.name}
          <span className="block text-xs font-semibold text-text-muted">{place.weekday === null ? "By its ready day" : longDay(dayInWeek(monday, place.weekday))}</span>
        </h2>
        {spots.over ? (
          <span className={chipClass("warning")} data-testid="spots">
            {spots.text}
          </span>
        ) : (
          <span className="text-[13px] font-semibold tabular-nums text-text-muted" data-testid="spots">
            {spots.text}
          </span>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="border-t border-divider px-3.5 py-1.5 text-[13px] text-text-muted">Nothing</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {rows.map((r) => (
            <li key={r.dateId} className="flex flex-col gap-2 border-t border-divider px-3.5 py-1.5" data-testid="plan-row">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/communications/${r.itemId}`} className="block text-[15px] font-semibold leading-snug text-text no-underline hover:underline">
                    {r.title}
                  </Link>
                  <span className="text-[13px] text-text-muted">
                    {r.owner}
                    {place.weekday === null ? ` · ${shortDay(r.day)}` : ""}
                  </span>
                </div>
                <Chip variant={r.state === "ready" ? "success" : r.late ? "warning" : "neutral"}>{r.state === "ready" ? "Ready" : r.late ? "Late" : "To do"}</Chip>
              </div>
              {plan.canManage && spots.over ? <OverControls dateId={r.dateId} day={r.day} title={r.title} options={moveOptions(plan, place, r, plan.taken[r.itemPlaceId] ?? [])} /> : null}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
