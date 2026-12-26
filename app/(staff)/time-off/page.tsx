import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { iconButton } from "@/app/ui/styles";
import { actorFromSession } from "@/src/access";
import { getMyTimeOff, type MyTimeOff } from "@/src/access/time-off-views";
import { requireStaffSession } from "@/src/identity/session";
import { SavedMessage } from "../roles/ui";
import { AskButton } from "./ask-button";
import { StateChip } from "./home-rows";
import { OwnRow } from "./own-row";

export const dynamic = "force-dynamic";
export const metadata = { title: "My time off" };

/** Story 24.1: one's own time off, by year. Days are listed, not counted. Not there until time off is set up. */
export default async function MyTimeOffPage({ searchParams }: { searchParams: Promise<{ year?: string | string[] }> }) {
  const staff = await requireStaffSession();
  const { year } = await searchParams;
  const data = await getMyTimeOff(actorFromSession(staff), typeof year === "string" ? year : null);
  if (!data) notFound();
  const now = Number(data.today.slice(0, 4));
  const shown = Number(data.year);
  return (
    <section className="mx-auto flex w-full max-w-[640px] flex-col gap-5" data-testid="my-time-off">
      <header className="flex flex-col gap-1">
        <Link href="/" className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-accent no-underline hover:underline">
          <ChevronLeft size={16} />
          Home
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1>My time off</h1>
          <nav aria-label="Year" className="flex items-center gap-1">
            <Link href={`/time-off?year=${shown - 1}`} aria-label={`${shown - 1}`} className={iconButton({ variant: "ghost" })}>
              <ChevronLeft size={16} />
            </Link>
            <span className="font-semibold tabular-nums">{shown}</span>
            {shown <= now ? (
              <Link href={`/time-off?year=${shown + 1}`} aria-label={`${shown + 1}`} className={iconButton({ variant: "ghost" })}>
                <ChevronRight size={16} />
              </Link>
            ) : (
              <span className="size-9 max-[759px]:size-11" />
            )}
          </nav>
        </div>
      </header>
      <AskButton today={data.today} label="Ask for time off" plus primary className="self-start max-[759px]:w-full" />
      {shown >= now || data.coming.length > 0 ? <List title="Coming up" rows={data.coming} today={data.today} none="Nothing coming up." /> : null}
      {shown <= now ? <List title={shown === now ? "Earlier this year" : `In ${shown}`} rows={data.earlier} today={data.today} none="Nothing here." /> : null}
      <SavedMessage />
    </section>
  );
}

function List({ title, rows, today, none }: { title: string; rows: MyTimeOff[]; today: string; none: string }) {
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="m-0">{title}</h2>
      {rows.length > 0 ? (
        <ul className="m-0 list-none divide-y divide-divider overflow-hidden rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
          {rows.map((r) => (
            <OwnRow key={r.id} r={r} today={today} chip={r.last < today && r.state === "yes" ? null : <StateChip state={r.state} />} />
          ))}
        </ul>
      ) : (
        <p className="m-0 text-base text-text-muted">{none}</p>
      )}
    </section>
  );
}
