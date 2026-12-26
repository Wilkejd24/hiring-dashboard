import type { MyTimeOff } from "@/src/access/time-off-views";
import { OwnRow } from "./own-row";
import { StateChip } from "./state-chip";

/** One list of one's own time off. */
export function List({ title, rows, today, none }: { title: string; rows: MyTimeOff[]; today: string; none: string }) {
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
