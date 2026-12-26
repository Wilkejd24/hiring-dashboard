/** What shows while stage changes are held past Draft: the warning, Save stages and Discard. */
import { primaryButton, textButton } from "@/components/controls/styles";

export function StageUnsavedChanges({
  applicationCount,
  movesPeople,
  pending,
  onSave,
  onDiscard,
}: {
  applicationCount: number;
  /** A removed stage has people, who move on saving. */
  movesPeople: boolean;
  pending: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  return (
    <>
      <div
        className="mt-4 rounded-(--radius) border border-warning-text/25 border-l-4 border-l-warning-text bg-warning-bg px-3 py-2.5 text-sm text-text"
        data-testid="unsaved-banner"
      >
        You have unsaved stage changes.
        {applicationCount > 0 ? " Once saved, they apply to everyone in this role." : ""}
        {movesPeople ? " People in a removed stage move when you save." : ""}
      </div>
      <div className="mt-2.5 flex gap-2">
        <button type="button" className={primaryButton} disabled={pending} onClick={onSave}>
          {pending ? "Save stages…" : "Save stages"}
        </button>
        <button
          type="button"
          className={textButton}
          disabled={pending}
          onClick={onDiscard}
        >
          Discard changes
        </button>
      </div>
    </>
  );
}
