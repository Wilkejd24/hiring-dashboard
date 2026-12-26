/** What shows while steps or questions have unsaved changes: the warning, Save and Discard. */
import { primaryButton, textButton } from "@/components/controls/styles";

export function StepsUnsavedBar({
  part,
  draft,
  applicationCount,
  pending,
  onSave,
  onDiscard,
}: {
  part: "steps" | "questions";
  draft: boolean;
  applicationCount: number;
  pending: boolean;
  onSave: () => Promise<boolean>;
  onDiscard: () => void;
}) {
  return (
    <>
      {!draft ? (
        <div
          className="mt-4 rounded-(--radius) border border-warning-text/25 border-l-4 border-l-warning-text bg-warning-bg px-3 py-2.5 text-sm text-text"
          data-testid="steps-unsaved-banner"
        >
          You have unsaved {part === "steps" ? "step" : "question"} changes.
          {applicationCount > 0 ? ` Candidates already in this role keep the ${part === "steps" ? "steps" : "questions"} they were given.` : ""}
        </div>
      ) : null}
      <div className="mt-2.5 flex gap-2">
        {!draft ? (
          <button type="button" className={primaryButton} disabled={pending} onClick={() => void onSave()}>
            {pending ? `Save ${part === "steps" ? "steps" : "questions"}…` : `Save ${part === "steps" ? "steps" : "questions"}`}
          </button>
        ) : null}
        <button type="button" className={textButton} disabled={pending} onClick={onDiscard}>
          Discard changes
        </button>
      </div>
    </>
  );
}
