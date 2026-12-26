import { Check, TriangleAlert } from "@/components/icons/icons";
import type { ToAnswer } from "@/data/access/time-off-views";
import { listWords, overlapWords, weeksToShow } from "@/data/time-off/model";
import { WeekStrip } from "./week-strip";
import { firstNameOrAll } from "@/data/core/first-name";

const WEEKS = 4;

/** Story 24.2: who else is off on the days of a request, beside its Yes. */
export function RequestOthers({ r, today }: { r: ToAnswer; today: string }) {
  const off = overlapWords(r, r.others);
  const asked = [...new Set(r.others.filter((o) => o.asked).map((o) => firstNameOrAll(o.name)))];
  const weeks = weeksToShow(r, r.others);
  const own = { ...r, who: r.personId, asked: true };
  return (
    <div className="flex max-w-[600px] flex-col gap-2">
      {off ? (
        <p className="m-0 flex items-center gap-1.5 text-sm font-semibold text-warning-text">
          <TriangleAlert size={16} className="shrink-0" />
          {off}
        </p>
      ) : (
        <p className="m-0 flex items-center gap-1.5 text-sm font-semibold text-success-text">
          <Check size={16} className="shrink-0" />
          Nobody else is off
        </p>
      )}
      {asked.length > 0 ? <p className="m-0 text-sm text-text-muted">{listWords(asked)} asked for some of these days too.</p> : null}
      {weeks.slice(0, WEEKS).map((monday) => (
        <WeekStrip key={monday} monday={monday} off={[own, ...r.others]} today={today} />
      ))}
      {weeks.length > WEEKS ? <p className="m-0 text-sm text-text-muted">And {weeks.length - WEEKS} more weeks.</p> : null}
    </div>
  );
}
