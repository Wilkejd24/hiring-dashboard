import { Stepper } from "@/components/display/stepper";
import { stageLabelText, type Stage, type StageLabel } from "@/data/hiring/setup-definition";

/**
 * E07-REQ-115: the role's stages in order with the current one marked. Read only: Move stays the only way to change stage.
 * The shared Stepper shows every stage from 760px; below that only the current one.
 */
export function StageStrip({ stages, stage, currentName, currentTestId }: { stages: Stage[]; stage: StageLabel; currentName?: React.ReactNode; currentTestId?: string }) {
  const index = stages.findIndex((s) => s.id === stage.stageId);
  // In a stage the role no longer has: its name, and how to move them out.
  if (index < 0)
    return (
      <div data-testid="stage-strip">
        {currentName ? <p className="m-0 text-sm font-semibold" data-testid={currentTestId}>{currentName}</p> : null}
        <p className="m-0 text-sm text-text-muted">In {stageLabelText(stage)}. Use Move to put them in another stage.</p>
      </div>
    );
  return (
    <div data-testid="stage-strip">
      <Stepper stages={stages.map((s) => s.name)} current={index} label="Stages" currentName={currentName} currentTestId={currentTestId} />
    </div>
  );
}
