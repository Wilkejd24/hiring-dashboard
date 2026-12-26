"use client";

import { useState, useTransition } from "react";
import { SCORECARD_ITEMS_MAX } from "@/data/hiring/scorecard-text";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { inputClass, secondaryButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { saveScorecardItemsAction } from "./scorecard-actions";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** Epic 16 story 5: the things interviewers rate for this role. Closed until asked for. */
export function ScorecardItemsForm({ roleId, items }: { roleId: string; items: string[] }) {
  const [text, setText] = useState(items.join("\n"));
  const [kept, setKept] = useState(text);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  useUnsavedGuard(text.trim() !== kept.trim() && !pending, "Discard your changes to the scorecard?");
  return (
    <details data-testid="scorecard-items">
      <summary className="min-h-9 cursor-pointer py-1 font-semibold max-[759px]:min-h-11">
        Interview scorecard{items.length > 0 ? ` (${items.length})` : ""}
      </summary>
      <form
        className="mt-2 flex flex-col items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          startTransition(async () => {
            const result = await saveScorecardItemsAction(roleId, text).catch(() => null);
            if (result?.ok) {
              setKept(text);
              announceSaved("Scorecard saved");
            } else setError(result?.error.message ?? COULD_NOT_SAVE);
          });
        }}
      >
        <label htmlFor="scorecard-list" className="text-sm font-semibold">
          Things to rate
        </label>
        <textarea id="scorecard-list" rows={5} className={inputClass} value={text} onChange={(e) => setText(e.target.value)} aria-describedby="scorecard-list-hint" />
        <p id="scorecard-list-hint" className="m-0 text-sm text-text-muted">
          One per line, up to {SCORECARD_ITEMS_MAX}. Each interviewer rates these after the interview. Leave empty for no scorecard.
        </p>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <button type="submit" className={secondaryButton} disabled={pending}>
          {pending ? "Saving…" : "Save scorecard"}
        </button>
      </form>
    </details>
  );
}
