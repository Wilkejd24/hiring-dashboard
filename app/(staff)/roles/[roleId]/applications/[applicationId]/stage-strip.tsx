import type { Stage } from "@/src/hiring/setup-definition";

/**
 * E07-REQ-115: the stages of the application's own setup version in order with
 * the current one marked. Read only: Move stays the only way to change stage.
 * Below 760px it is one line, "Stage <n> of <total> · <name>".
 */
export function StageStrip({ stages, currentStageId }: { stages: Stage[]; currentStageId: string }) {
  const index = stages.findIndex((s) => s.id === currentStageId);
  if (index < 0) return null;
  return (
    <div data-testid="stage-strip">
      <p className="m-0 text-sm font-semibold text-[#5e5b58] min-[760px]:hidden" data-testid="stage-strip-phone">
        Stage {index + 1} of {stages.length} · {stages[index].name}
      </p>
      <ol aria-label="Stages" className="m-0 hidden list-none flex-wrap gap-1 p-0 min-[760px]:flex" data-testid="stage-strip-laptop">
        {stages.map((s, i) => (
          <li
            key={s.id}
            aria-current={i === index ? "step" : undefined}
            className={`rounded-sm px-2.5 py-1 text-[13px] ${
              i === index ? "bg-espresso font-bold text-white" : i < index ? "bg-alabaster font-semibold text-charcoal" : "border border-alabaster font-semibold text-[#6d6a66]"
            }`}
          >
            {s.name}
          </li>
        ))}
      </ol>
    </div>
  );
}
