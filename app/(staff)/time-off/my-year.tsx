import { ChevronLeft, ChevronRight } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { iconButton } from "@/components/controls/styles";
import type { MyTimeOff, MyYear } from "@/data/access/time-off-views";
import { AskButton } from "./ask-button";
import { OwnRow } from "./own-row";
import { StateChip } from "./state-chip";

/** One's own time off of one year (stories 24.1 and 24.4). */

export function YearNav({ today, year, decides }: { today: string; year: string; decides: boolean }) {
  const shown = Number(year);
  const href = (n: number) => `/time-off?${decides ? "view=mine&" : ""}year=${n}`;
  return (
    <nav aria-label="Year" className="flex items-center gap-1">
      <Link href={href(shown - 1)} aria-label={`${shown - 1}`} className={iconButton({ variant: "ghost" })}>
        <ChevronLeft size={16} />
      </Link>
      <span className="font-semibold tabular-nums">{shown}</span>
      {shown <= Number(today.slice(0, 4)) ? (
        <Link href={href(shown + 1)} aria-label={`${shown + 1}`} className={iconButton({ variant: "ghost" })}>
          <ChevronRight size={16} />
        </Link>
      ) : (
        <span className="size-9 max-[759px]:size-11" />
      )}
    </nav>
  );
}

export function MyYearView({ data }: { data: MyYear }) {
  const now = Number(data.today.slice(0, 4));
  const shown = Number(data.year);
  return (
    <>
      <AskButton today={data.today} own={data.decides} label={data.decides ? "Add my time off" : "Ask for time off"} plus primary className="self-start max-[759px]:w-full" />
      {shown >= now || data.coming.length > 0 ? <List title="Coming up" rows={data.coming} today={data.today} own={data.decides} none="Nothing coming up." /> : null}
      {shown <= now ? <List title={shown === now ? "Earlier this year" : `In ${shown}`} rows={data.earlier} today={data.today} own={data.decides} none="Nothing here." /> : null}
    </>
  );
}

function List({ title, rows, today, own, none }: { title: string; rows: MyTimeOff[]; today: string; own: boolean; none: string }) {
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="m-0">{title}</h2>
      {rows.length > 0 ? (
        <ul className="m-0 list-none divide-y divide-divider overflow-hidden rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
          {rows.map((r) => (
            <OwnRow key={r.id} r={r} today={today} own={own} chip={r.last < today && r.state === "yes" ? null : <StateChip state={r.state} />} />
          ))}
        </ul>
      ) : (
        <p className="m-0 text-base text-text-muted">{none}</p>
      )}
    </section>
  );
}
