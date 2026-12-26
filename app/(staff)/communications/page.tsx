import type { Metadata } from "next";
import { Card } from "@/components/display/card";
import { Chip } from "@/components/display/chip";
import { EmptyState } from "@/components/display/empty-state";
import { ChevronRight, Megaphone } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { button } from "@/components/controls/styles";
import { getPlan, type Plan } from "@/data/access/communications";
import { addDays, longDay, monthDay, weekStart, weekWords } from "@/data/communications/days";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { AddButton, AddWindow } from "./add-window";
import { load, one } from "./load";
import { OverNote } from "./over-note";
import { PlaceGlyph } from "@/components/communications/place-icon";
import { ReadyButton } from "./ready-button";
import { AskButton } from "./requests/ask-button";
import { channelsOf, moveOptions, type Channel, type Line } from "./week";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "This week · Communications" };

/** Stories 22.1 and 22.10, the first screen: what goes where this week, by channel, the soonest first. */
export default async function ThisWeekPage({ searchParams }: { searchParams: Promise<{ week?: string | string[] }> }) {
  const asked = one((await searchParams).week);
  const found = await load((actor) => getPlan(actor, asked));
  if (!found) return <Refused />;
  const plan = found.data;
  const monday = plan.weeks[0]!;
  const thisWeek = weekStart(plan.today);
  const now = monday === thisWeek;
  const channels = channelsOf(plan);
  const lines = channels.flatMap((c) => c.lines);
  const left = lines.filter((l) => !l.ready).length;
  const late = lines.filter((l) => l.chip?.tone === "danger").length;

  const page = (
    <section className="mx-auto flex w-full max-w-[860px] flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1>{now ? "This week" : monday === addDays(thisWeek, 7) ? "Next week" : monday === addDays(thisWeek, -7) ? "Last week" : `Week of ${monthDay(monday)}`}</h1>
          <p className="m-0 text-sm font-semibold text-text-muted" data-testid="week-line">
            {weekWords(monday)}
            {plan.canManage && lines.length > 0 ? ` · ${left === 0 ? "everything is ready" : left === 1 ? "1 thing to get ready" : `${left} things to get ready`}` : ""}
            {late > 0 && plan.canManage ? (
              <>
                , <span className="text-danger-text">{late} late</span>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-[759px]:w-full">
          {now ? null : (
            <Link href="/communications" className={`${button({ variant: "ghost" })} min-h-11`}>
              Back to this week
            </Link>
          )}
          <Link href={`/communications?week=${addDays(monday, 7)}`} className={`${button({ variant: "secondary" })} min-h-11`}>
            {now ? "Next week" : "Week after"}
            <ChevronRight size={18} />
          </Link>
          {plan.canManage ? <AddButton from={monday} /> : <AskButton />}
        </div>
      </header>

      {plan.empty ? (
        <Card>
          <EmptyState
            icon={<Megaphone size={24} />}
            title="Nothing is on the plan yet"
            hint={plan.canManage ? "Add something, or say yes to a request, and what goes out shows here." : "Once something is added, you will see here what goes out and where."}
            action={null}
          />
        </Card>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {channels.map((c) => (
            <ChannelCard key={c.name} channel={c} plan={plan} now={now} />
          ))}
        </ul>
      )}
      <SavedMessage />
    </section>
  );
  return plan.canManage ? (
    <AddWindow today={plan.today} places={plan.places.filter((p) => p.inUse)} counts={plan.counts} events={plan.eventChoices}>
      {page}
    </AddWindow>
  ) : (
    page
  );
}

function ChannelCard({ channel, plan, now }: { channel: Channel; plan: Plan; now: boolean }) {
  const { name, icon, day, lines, over } = channel;
  return (
    <li className="overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card" data-testid="channel" data-channel={name}>
      <div className="flex items-center gap-2.5 bg-accent-soft px-4 py-2.5 text-accent-soft-text">
        <PlaceGlyph icon={icon} className="shrink-0" />
        <h2 className="m-0 min-w-0 flex-1 text-base text-text">{name}</h2>
        {day ? <span className="text-right text-sm font-semibold">{longDay(day)}</span> : null}
      </div>
      {over.map((o) => (
        <OverNote key={o.placeId} words={o.words} items={o.rows.map(({ row, place }) => ({ dateId: row.dateId, day: row.day, title: row.title, options: moveOptions(plan, place, row, plan.taken[row.itemPlaceId] ?? []) }))} />
      ))}
      {lines.length === 0 ? (
        <p className="m-0 border-t border-divider px-4 py-3 text-sm text-text-muted">{channel.gone ? "Nothing more this week" : now ? "Nothing this week" : "Nothing planned"}</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {lines.map((l) => (
            <LineRow key={l.key} line={l} under={[day ? "" : longDay(l.day), l.where].filter(Boolean).join(" · ")} channel={name} works={plan.canManage} />
          ))}
        </ul>
      )}
    </li>
  );
}

function LineRow({ line, under, channel, works }: { line: Line; under: string; channel: string; works: boolean }) {
  const { chip } = line;
  return (
    <li className="flex min-h-14 items-center gap-4 border-t border-divider px-4 py-1.5" data-testid="plan-row">
      <div className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <Link href={`/communications/${line.itemId}`} className="break-words font-semibold text-text no-underline hover:underline">
            {line.title}
          </Link>
          {works && chip ? chip.tone === "design" ? <Soft>{chip.words}</Soft> : <Chip variant={chip.tone}>{chip.words}</Chip> : null}
        </span>
        {under || works ? (
          <span className="block break-words text-sm text-text-muted">
            {under}
            {works ? <span className="min-[760px]:hidden">{under ? ` · ${line.owner}` : line.owner}</span> : null}
          </span>
        ) : null}
      </div>
      {works ? (
        <>
          <span className="text-sm text-text-muted max-[759px]:hidden">{line.owner}</span>
          <span className="flex shrink-0 flex-col items-end min-[760px]:min-w-[104px] max-w-[50%] gap-2">{line.ready ? <Chip variant="success">Ready</Chip> : <ReadyButton places={line.places} of={`${line.title}, ${channel}`} />}</span>
        </>
      ) : line.mine ? (
        <Soft>Yours</Soft>
      ) : null}
    </li>
  );
}

function Soft({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex h-[22px] shrink-0 items-center whitespace-nowrap rounded-full bg-accent-soft px-2 text-xs font-semibold text-accent-soft-text">{children}</span>;
}
