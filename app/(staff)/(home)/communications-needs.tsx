import { Megaphone } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import type { ToDo } from "@/src/access/communications";
import { dueWords } from "@/src/communications/due";

const ROWS = 5;

/** One's own communications work that is due within two days or late (story 22.2). Nothing to show: no section. */
export function ownDue(work: ToDo) {
  const places = work.places.map((p) => ({ key: p.itemPlaceId, ownerId: p.ownerId, title: p.title, what: p.placeName, due: p.due, day: p.day }));
  const design = work.design.map((d) => ({ key: `design-${d.itemId}`, ownerId: d.ownerId, title: d.title, what: d.state === "to_send" ? "Send to the design team" : d.state === "with_design" ? "First draft from design" : "Approve the design", due: d.due, day: d.day }));
  return [...design, ...places].filter((j) => j.ownerId === work.me && j.due.kind !== "later").sort((a, b) => a.day.localeCompare(b.day));
}

export function CommunicationsNeeds({ jobs, today }: { jobs: ReturnType<typeof ownDue>; today: string }) {
  if (jobs.length === 0) return null;
  return (
    <section aria-labelledby="home-comms" className="flex flex-col gap-2.5" data-testid="home-communications">
      <h2 id="home-comms">Needs you in Communications</h2>
      <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
        {jobs.slice(0, ROWS).map((j) => (
          <li key={j.key} className="flex items-center gap-3 px-5 py-3.5 max-[759px]:px-4">
            <Megaphone size={20} className="shrink-0 text-text-muted" />
            <div className="min-w-0 flex-1">
              <p className="m-0 break-words font-semibold">{j.title}</p>
              <p className="m-0 text-sm text-text-muted">
                {j.what} · {dueWords(j.due, today)}
              </p>
            </div>
            <Link href="/communications/to-do" className={`${button({ variant: "secondary" })} shrink-0`}>
              Open<span className="sr-only"> To do for {j.title}</span>
            </Link>
          </li>
        ))}
      </ul>
      {jobs.length > ROWS ? (
        <p className="m-0 text-sm">
          <Link href="/communications/to-do" className="inline-flex min-h-8 items-center font-semibold text-accent no-underline hover:underline max-[759px]:min-h-11">
            See all {jobs.length} in To do
          </Link>
        </p>
      ) : null}
    </section>
  );
}
