/** The four numbered steps across the top of the import, with the current one marked. */
import type { Step } from "./import-types";

const STEPS: { n: Step; label: string }[] = [
  { n: 1, label: "Choose file" },
  { n: 2, label: "Match stages" },
  { n: 3, label: "Review" },
  { n: 4, label: "Done" },
];

export function ImportProgress({ step }: { step: Step }) {
  return (
    <ol className="flex flex-wrap gap-x-1 border-b border-border" aria-label="Import steps">
      {STEPS.map((s) => (
        <li
          key={s.n}
          aria-current={s.n === step ? "step" : undefined}
          className={`-mb-px border-b-2 px-3.5 py-2 text-[13px] font-semibold ${
            s.n === step ? "border-brand text-text" : s.n < step ? "border-transparent text-success-text" : "border-transparent text-text-muted"
          }`}
        >
          {s.n} · {s.label}
        </li>
      ))}
    </ol>
  );
}
