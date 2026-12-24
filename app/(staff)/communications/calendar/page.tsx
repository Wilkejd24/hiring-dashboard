import type { Metadata } from "next";
import { Fragment } from "react";
import { Card } from "@/app/ui/card";
import { EmptyState } from "@/app/ui/empty-state";
import { Calendar, Megaphone } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { getPlan } from "@/src/access/communications";
import { addDays, weekLabel, weekStart } from "@/src/communications/days";
import { placeChip } from "@/src/communications/due";
import type { PlaceRule } from "@/src/communications/model";
import { Refused } from "../../refused";
import { AddButton } from "../add-button";
import { load, one } from "../load";
import { PlaceGlyph } from "../place-icon";
import type { PlanRow } from "../week";
import { WeekNav } from "../week-nav";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Calendar · Communications" };

const WEEKS = 6;
const STEP = 4;

type Entry = { itemId: string; title: string; places: string[]; ready: boolean; words: string; warn: boolean; design: boolean; owner: string; mine: boolean };

/** One line an item, however many of these places it is in. */
function entries(rows: PlanRow[], places: PlaceRule[], today: string): Entry[] {
  const order = new Map(places.map((p, i) => [p.id, i]));
  const byItem = new Map<string, PlanRow[]>();
  for (const r of rows) byItem.set(r.itemId, [...(byItem.get(r.itemId) ?? []), r]);
  return [...byItem.values()].map((all) => {
    const sorted = [...all].sort((a, b) => order.get(a.placeId)! - order.get(b.placeId)!);
    // The most pressing of its places speaks for it: late, then due soon (the earliest day), then to do.
    const rank = (r: PlanRow) => (r.state === "ready" ? "5" : r.due.kind === "late" || r.design?.late ? "0" : r.due.kind === "soon" ? `1${r.due.day}` : r.design && r.design.state !== "approved" && r.design.state !== "to_send" ? "2" : "3");
    const open = [...sorted].sort((a, b) => rank(a).localeCompare(rank(b)))[0];
    const chip = placeChip(open.state, open.due, today, open.design);
    return {
      itemId: open.itemId,
      title: open.title,
      places: [...new Set(sorted.map((r) => places.find((p) => p.id === r.placeId)!.name))],
      ready: sorted.every((r) => r.state === "ready"),
      words: chip.words,
      warn: chip.tone === "warning",
      design: chip.tone === "design",
      owner: open.owner,
      mine: sorted.some((r) => r.mine),
    };
  });
}

const first = (name: string) => name.trim().split(/\s+/)[0];

/** Story 22.1: weeks down, places across; a list by week on a phone. */
export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  const asked = one((await searchParams).from);
  const found = await load((actor) => getPlan(actor, asked, WEEKS));
  if (!found) return <Refused />;
  const plan = found.data;
  const start = plan.weeks[0];
  const thisWeek = weekStart(plan.today);
  const used = plan.places.filter((p) => p.inUse || plan.rows.some((r) => r.placeId === p.id));
  const columns = [...new Set(used.map((p) => p.columnName))].map((name) => ({ name, places: used.filter((p) => p.columnName === name) }));
  const inWeek = (monday: string) => plan.rows.filter((r) => weekStart(r.day) === monday);

  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1>What’s going out</h1>
          <p className="text-sm font-semibold text-text-muted">
            {start === thisWeek ? (plan.late === 0 ? "Nothing is late" : plan.late === 1 ? "1 thing is late" : `${plan.late} things are late`) : `From ${weekLabel(start)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-[759px]:w-full">
          <WeekNav
            earlier={`/communications/calendar?from=${addDays(start, -7 * STEP)}`}
            later={`/communications/calendar?from=${addDays(start, 7 * STEP)}`}
            home={start === thisWeek ? null : "/communications/calendar"}
            earlierLabel="Earlier weeks"
            laterLabel="Later weeks"
          />
          {plan.canManage ? <AddButton /> : null}
        </div>
      </header>

      {plan.empty ? (
        <Card>
          <EmptyState
            icon={<Calendar size={24} />}
            title="Nothing is on the plan yet"
            hint={plan.canManage ? "Add the first thing that needs to go out. Its places and dates fill in by themselves." : "Once something is added, it shows here by week."}
            action={plan.canManage ? <AddButton label="Add the first thing" /> : null}
          />
        </Card>
      ) : (
        <>
          <div className="overflow-x-auto rounded-(--radius-lg) border border-border bg-surface shadow-card max-[999px]:hidden" data-testid="calendar-grid">
            <div role="table" aria-label="Calendar" className="grid" style={{ gridTemplateColumns: `116px repeat(${columns.length}, minmax(104px, 1fr))` }}>
              <div role="row" className="contents">
                <div role="columnheader" className="border-b border-divider bg-surface-subtle p-2 text-xs font-semibold text-text-muted">
                  Week
                </div>
                {columns.map((c) => (
                  <div role="columnheader" key={c.name} className="flex items-center gap-1.5 border-b border-l border-divider bg-surface-subtle p-2 text-xs font-semibold text-text-muted">
                    <PlaceGlyph icon={c.places[0].icon} size={14} className="shrink-0" />
                    {c.name}
                  </div>
                ))}
              </div>
              {plan.weeks.map((monday) => {
                const rows = inWeek(monday);
                const now = monday === thisWeek ? "bg-callout-bg" : "";
                return (
                  <div role="row" key={monday} className="contents">
                    <div role="rowheader" className={`border-b border-divider p-2 text-[13px] font-bold ${now}`}>
                      <Link href={`/communications?week=${monday}`} className="text-text no-underline hover:underline">
                        {weekLabel(monday)}
                      </Link>
                      {monday === thisWeek ? <span className="block text-xs font-semibold text-text-muted">This week</span> : null}
                    </div>
                    {columns.map((c) => {
                      const cell = entries(
                        rows.filter((r) => c.places.some((p) => p.id === r.placeId)),
                        plan.places,
                        plan.today,
                      );
                      return (
                        <div role="cell" key={c.name} className={`flex min-w-0 flex-col gap-1.5 border-b border-l border-divider p-1.5 ${now}`}>
                          {cell.length === 0 ? <span className="text-xs text-text-muted">Nothing</span> : null}
                          {cell.map((e) => (
                            <Link
                              key={e.itemId}
                              href={`/communications/${e.itemId}`}
                              className={`block break-words rounded-md border px-2 py-1.5 text-xs font-semibold leading-snug text-text no-underline hover:underline ${
                                e.ready ? "border-success-text/20 bg-success-bg" : e.warn ? "border-warning-text/30 bg-warning-bg" : "border-border-strong bg-surface"
                              }`}
                            >
                              {e.title}
                              <span className={`block font-medium ${e.ready ? "text-success-text" : e.warn ? "text-warning-text" : "text-text-muted"}`}>
                                {e.ready ? "Ready" : e.warn || e.design ? `${e.words} · ${first(e.owner)}` : first(e.owner)}
                              </span>
                            </Link>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
          <p className="flex flex-wrap gap-4 text-xs text-text-muted max-[999px]:hidden">
            <Key tone="border-success-text/20 bg-success-bg" label="Ready" />
            <Key tone="border-border-strong bg-surface" label="Being worked on" />
            <Key tone="border-warning-text/30 bg-warning-bg" label="Late or due" />
          </p>

          <div className="flex flex-col gap-5 min-[1000px]:hidden" data-testid="calendar-list">
            {plan.weeks.map((monday) => {
              const list = entries(inWeek(monday), plan.places, plan.today);
              return (
                <Fragment key={monday}>
                  <div className="flex flex-col gap-2">
                    <h2 className="m-0 text-base">{monday === thisWeek ? "This week" : weekLabel(monday)}</h2>
                    {list.length === 0 ? (
                      <p className="text-sm text-text-muted">Nothing</p>
                    ) : (
                      <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
                        {list.map((e) => (
                          <li key={e.itemId} className="relative flex items-center gap-3 px-4 py-3">
                            <Megaphone size={18} className="shrink-0 text-text-muted" />
                            <div className="min-w-0 flex-1">
                              <Link href={`/communications/${e.itemId}`} className="font-semibold text-text no-underline after:absolute after:inset-0 after:content-['']">
                                {e.title}
                              </Link>
                              <span className="block text-sm text-text-muted">{e.places.join(" · ")}</span>
                              <span className="block text-sm text-text-muted">
                                {e.ready || e.warn || e.design ? e.words : "Being worked on"} · {e.owner}
                              </span>
                            </div>
                            {e.mine ? <span className="inline-flex h-[22px] items-center whitespace-nowrap rounded-full bg-accent-soft px-2 text-xs font-semibold text-accent-soft-text">Yours</span> : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </Fragment>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

function Key({ tone, label }: { tone: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={`size-3 rounded-sm border ${tone}`} />
      {label}
    </span>
  );
}
