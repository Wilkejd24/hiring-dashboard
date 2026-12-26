import type { Metadata } from "next";
import { Check } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { getCalendar, type CalendarView } from "@/data/access/communications-calendar";
import { addDays, dayInWeek, longDay, shortDay, WEEKDAY_NAMES, weekdayOf, weekStart, weekWords } from "@/data/communications/days";
import { placeChip } from "@/data/communications/due";
import type { PlaceRule } from "@/data/communications/model";
import { dayWords } from "@/data/communications/next";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { AddButton, AddSpot, AddWindow } from "../add-window";
import { load, one } from "../load";
import { AskButton } from "../ask-button";
import { type PlanRow } from "../week";
import { WeekNav } from "../week-nav";
import { EventsCard } from "./events-card";
import { firstNameOf } from "@/data/core/first-name";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Calendar · Communications" };

const WEEKS = 6;
const STEP = 4;

type Tone = "ready" | "late" | "due" | "design" | "plain";
type Entry = { itemId: string; title: string; places: string[]; tone: Tone; words: string; mine: boolean };

const BOX: Record<Tone, string> = {
  ready: "border-transparent bg-success-bg",
  late: "border-transparent bg-danger-bg",
  due: "border-transparent bg-warning-bg",
  design: "border-transparent bg-accent-soft",
  plain: "border-border-strong bg-surface",
};
const WORDS: Record<Tone, string> = { ready: "text-success-text", late: "text-danger-text", due: "text-warning-text", design: "text-accent-soft-text", plain: "text-text-muted" };
const RANK: Tone[] = ["late", "due", "design", "plain", "ready"];

/** Where one place stands, in as few words as it takes. */
function standing(r: PlanRow, today: string): { tone: Tone; words: string } {
  const chip = placeChip(r.state, r.due, today, r.design);
  if (chip.tone === "success") return { tone: "ready", words: "Ready" };
  if (r.due.kind === "late") return { tone: "late", words: `${dayWords(r.day, today).words} · ${firstNameOf(r.owner)}` };
  if (chip.tone === "design") return { tone: "design", words: "Waiting for the design" };
  return chip.tone === "warning" ? { tone: "due", words: `${chip.words} · ${firstNameOf(r.owner)}` } : { tone: "plain", words: firstNameOf(r.owner) };
}

/** One line an item, however many of these places it is in: the most pressing of them speaks for it. */
function entries(rows: PlanRow[], places: PlaceRule[], today: string): Entry[] {
  const order = new Map(places.map((p, i) => [p.id, i]));
  return [...new Set(rows.map((r) => r.itemId))].map((itemId) => {
    const all = rows.filter((r) => r.itemId === itemId).sort((a, b) => order.get(a.placeId)! - order.get(b.placeId)!);
    const says = all.map((r) => standing(r, today)).sort((a, b) => RANK.indexOf(a.tone) - RANK.indexOf(b.tone))[0]!;
    return { itemId, title: all[0]!.title, places: [...new Set(all.map((r) => places[order.get(r.placeId)!]!.columnName))], ...says, mine: all.some((r) => r.mine) };
  });
}

/** "Stage, Friday email, slides". */
const listed = (names: string[]) => names.map((n, i) => (i === 0 || /^[A-Z][a-z]*day\b/.test(n) ? n : n.charAt(0).toLowerCase() + n.slice(1))).join(", ");

type What = CalendarView["happening"][number];
const SAYS = { on: "", waiting: "needs an answer", unplanned: "No plan yet" } as const;
const dayIn = (day: string) => `${WEEKDAY_NAMES[weekdayOf(day)]} ${Number(day.slice(8))}`;

/** Story 22.9: what is happening each week, beside what goes out for it. Staff see the same weeks without the work behind them. */
export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  const asked = one((await searchParams).from);
  const found = await load((actor) => getCalendar(actor, asked, WEEKS));
  if (!found) return <Refused />;
  const { plan, happening, open, events } = found.data;
  const { today, canManage } = plan;
  const start = plan.weeks[0]!;
  const thisWeek = weekStart(today);
  const used = plan.places.filter((p) => p.inUse || plan.rows.some((r) => r.placeId === p.id));
  const columns = [...new Set(used.map((p) => p.columnName))].map((name) => ({ name, places: used.filter((p) => p.columnName === name) }));
  const weeks = plan.weeks.map((monday) => ({ monday, now: monday === thisWeek, rows: plan.rows.filter((r) => weekStart(r.day) === monday), on: happening.filter((h) => weekStart(h.day) === monday) }));

  /** Room in a channel that week, on a day still ahead: nothing there yet, or a place of its own with spots left. */
  const free = (c: (typeof columns)[number], monday: string, rows: PlanRow[]) => {
    const places = c.places.filter((p) => p.inUse);
    if (!canManage || places.length === 0 || (places[0]!.weekday === null ? monday < thisWeek : dayInWeek(monday, places[0]!.weekday) < today)) return false;
    return !rows.some((r) => places.some((p) => p.id === r.placeId)) || (places.length === 1 && open.includes(`${places[0]!.id}:${monday}`));
  };

  const page = (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1>Calendar</h1>
          {canManage && plan.late > 0 ? <p className="m-0 text-sm font-semibold text-danger-text">{plan.late === 1 ? "1 thing is late" : `${plan.late} things are late`}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 max-[759px]:w-full">
          <WeekNav
            earlier={`/communications/calendar?from=${addDays(start, -7 * STEP)}`}
            later={`/communications/calendar?from=${addDays(start, 7 * STEP)}`}
            home={start === thisWeek ? null : "/communications/calendar"}
          />
          {canManage ? <AddButton /> : <AskButton />}
        </div>
      </header>

      {events ? <EventsCard events={events} /> : null}

      <div className="overflow-x-auto rounded-(--radius-lg) border border-border bg-surface shadow-card max-[999px]:hidden" data-testid="calendar-grid">
        <div role="table" aria-label="Calendar" className="grid" style={{ gridTemplateColumns: `128px minmax(140px, 1.2fr) repeat(${columns.length}, minmax(104px, 1fr))` }}>
          <div role="row" className="contents">
            {["Week", "Happening", ...columns.map((c) => c.name)].map((name, i) => (
              <div role="columnheader" key={name} className={`border-b border-divider bg-surface-subtle p-2.5 text-[13px] font-semibold ${i > 0 ? "border-l" : ""}`}>
                {i === 0 ? <span className="sr-only">{name}</span> : name}
              </div>
            ))}
          </div>
          {weeks.map(({ monday, now, rows, on }) => {
            const tint = now ? "bg-callout-bg" : "";
            const cell = `flex min-w-0 flex-col gap-1.5 border-b border-l border-divider p-1.5 ${tint}`;
            return (
              <div role="row" key={monday} className="contents" data-testid="calendar-week">
                <div role="rowheader" className={`border-b border-divider p-2.5 text-[13px] font-bold ${tint}`}>
                  {weekWords(monday, shortDay)}
                  {now ? <span className="block text-xs font-semibold text-text-muted">This week</span> : null}
                </div>
                <div role="cell" className={cell}>
                  {on.map((h) => (
                    <Box key={h.key} href={h.href} title={h.title} tone={h.state === "on" ? "border-border bg-surface-subtle" : BOX.due} wordsTone={h.state === "on" ? WORDS.plain : WORDS.due}>
                      {[dayIn(h.day), SAYS[h.state]].filter(Boolean).join(" · ")}
                    </Box>
                  ))}
                </div>
                {columns.map((c) => (
                  <div role="cell" key={c.name} className={cell}>
                    {entries(
                      rows.filter((r) => c.places.some((p) => p.id === r.placeId)),
                      plan.places,
                      today,
                    ).map((e) => (
                      <Box key={e.itemId} href={`/communications/${e.itemId}`} title={e.title} tone={canManage ? BOX[e.tone] : BOX.plain} wordsTone={WORDS[e.tone]}>
                        {canManage ? (
                          <>
                            {e.tone === "ready" ? <Check size={13} className="mr-1 inline align-[-2px]" /> : null}
                            {e.words}
                          </>
                        ) : null}
                      </Box>
                    ))}
                    {free(c, monday, rows) ? <AddSpot channel={c.name} from={monday} week={weekWords(monday)} /> : null}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-5 min-[1000px]:hidden" data-testid="calendar-list">
        {weeks.map(({ monday, now, rows, on }) => {
          const out = entries(rows, plan.places, today);
          return (
            <div key={monday} className="flex flex-col gap-2" data-testid="calendar-week">
              <h2 className="m-0 text-base">{now ? "This week" : weekWords(monday)}</h2>
              {on.length + out.length === 0 ? (
                <p className="m-0 text-sm text-text-muted">Nothing yet</p>
              ) : (
                <div className="divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface shadow-card">
                  {on.length > 0 ? (
                    <Part name="Happening">
                      {on.map((h) => (
                        <Line key={h.key} href={h.href} title={h.title} under={longDay(h.day)} words={SAYS[h.state]} wordsTone={WORDS.due} />
                      ))}
                    </Part>
                  ) : null}
                  {out.length > 0 ? (
                    <Part name="Going out">
                      {out.map((e) => (
                        <Line key={e.itemId} href={`/communications/${e.itemId}`} title={e.title} under={listed(e.places)} words={canManage && e.tone !== "plain" ? e.words : ""} wordsTone={WORDS[e.tone]} mine={e.mine} />
                      ))}
                    </Part>
                  ) : null}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <SavedMessage />
    </section>
  );
  return canManage ? (
    <AddWindow today={today} places={plan.places.filter((p) => p.inUse)} counts={plan.counts} events={plan.eventChoices}>
      {page}
    </AddWindow>
  ) : (
    page
  );
}

function Box({ href, title, tone, wordsTone, children }: { href: What["href"]; title: string; tone: string; wordsTone: string; children: React.ReactNode }) {
  const look = `block break-words rounded-md border px-2 py-1.5 text-xs font-semibold leading-snug text-text ${tone}`;
  const inside = (
    <>
      {title}
      {children ? <span className={`block font-medium ${wordsTone}`}>{children}</span> : null}
    </>
  );
  return href ? (
    <Link href={href} className={`${look} no-underline hover:underline`}>
      {inside}
    </Link>
  ) : (
    <span className={look}>{inside}</span>
  );
}

function Part({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="px-4 py-3">
      <h3 className="m-0 mb-1 text-[13px] font-semibold text-text-muted">{name}</h3>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">{children}</ul>
    </div>
  );
}

function Line({ href, title, under, words, wordsTone, mine }: { href: What["href"]; title: string; under: string; words: string; wordsTone: string; mine?: boolean }) {
  return (
    <li className="relative flex min-h-11 items-center gap-3">
      <span className="min-w-0 flex-1">
        {href ? (
          <Link href={href} className="font-semibold text-text no-underline after:absolute after:inset-0 after:content-['']">
            {title}
          </Link>
        ) : (
          <span className="font-semibold">{title}</span>
        )}
        <span className="block text-sm text-text-muted">{under}</span>
        {words ? <span className={`block text-sm font-semibold ${wordsTone}`}>{words}</span> : null}
      </span>
      {mine ? <span className="inline-flex h-[22px] shrink-0 items-center whitespace-nowrap rounded-full bg-accent-soft px-2 text-xs font-semibold text-accent-soft-text">Yours</span> : null}
    </li>
  );
}
