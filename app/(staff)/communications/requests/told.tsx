import { longDay } from "@/data/communications/days";
import { NEED_LABELS, told, type Answers } from "@/data/communications/request";

/** What the person told us, need by need, for whoever reads the request. */
export function Told({ answers, note }: { answers: Answers; note: string }) {
  const parts = answers.needs.map((need) => ({ need, lines: told(need, answers, longDay) })).filter((p) => p.lines.length > 0);
  if (parts.length === 0 && !note) return null;
  return (
    <section aria-labelledby="told" className="flex flex-col gap-4 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card min-[760px]:p-5" data-testid="told">
      <h2 id="told" className="m-0 text-base">
        What was asked
      </h2>
      {parts.map(({ need, lines }) => (
        <div key={need} className="flex flex-col gap-2">
          <h3 className="m-0 text-sm font-semibold text-accent">{NEED_LABELS[need]}</h3>
          <dl className="m-0 flex flex-col gap-2 text-sm">
            {lines.map((l) => (
              <div key={l.label}>
                <dt className="text-text-muted">{l.label}</dt>
                <dd className="m-0 whitespace-pre-wrap break-words">{l.words}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      {note ? <p className="m-0 whitespace-pre-wrap break-words text-sm">{note}</p> : null}
      {answers.readOver ? <p className="m-0 text-[13px] text-text-muted">Someone else has read this over.</p> : null}
    </section>
  );
}
