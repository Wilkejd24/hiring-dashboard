import { Stepper } from "@/app/ui/stepper";
import { stageLabelText, type Stage, type StageLabel } from "@/src/hiring/setup-definition";

/**
 * E07-REQ-115: the role's stages in order with the current one marked. Read only: Move stays the only way to change stage.
 * The shared Stepper shows every stage from 760px; below that only the current one.
 */
export function StageStrip({ stages, stage }: { stages: Stage[]; stage: StageLabel }) {
  const index = stages.findIndex((s) => s.id === stage.stageId);
  return (
    <div data-testid="stage-strip">
      {index < 0 ? <p className="mt-0 mb-2 text-sm font-semibold">In {stageLabelText(stage)}. Use Move to put them in another stage.</p> : null}
      <Stepper stages={stages.map((s) => s.name)} current={index} label="Stages" />
    </div>
  );
}
