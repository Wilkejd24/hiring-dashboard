import { Stepper } from "@/app/ui/stepper";
import type { Stage } from "@/src/hiring/setup-definition";

/**
 * E07-REQ-115: the stages of the application's own setup version in order with
 * the current one marked. Read only: Move stays the only way to change stage.
 * The shared Stepper shows every stage from 760px; below that only the current one.
 */
export function StageStrip({ stages, currentStageId, currentName, currentTestId }: { stages: Stage[]; currentStageId: string; currentName?: React.ReactNode; currentTestId?: string }) {
  const index = stages.findIndex((s) => s.id === currentStageId);
  if (index < 0) return currentName ? <p className="text-sm font-semibold" data-testid={currentTestId}>{currentName}</p> : null;
  return (
    <div data-testid="stage-strip">
      <Stepper stages={stages.map((s) => s.name)} current={index} label="Stages" currentName={currentName} currentTestId={currentTestId} />
    </div>
  );
}
