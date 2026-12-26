"use client";

import { button } from "@/components/controls/styles";
import type { Spot } from "@/data/communications/attachment-kinds";
import { ErrorBox } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { useSave } from "@/components/forms/use-save";
import { addAttachmentsAction } from "../actions";
import { SpotEditor } from "./spot-editor";
import { useAttachments } from "./use-attachments";

/** Story 22.13: adding to a request that has been sent. Nothing is on it until "Add" is pressed. */
export function AddPanel({ requestId, spot, close }: { requestId: string; spot: Spot; close: () => void }) {
  const attachments = useAttachments();
  const { save, pending, error } = useSave();
  const { drafts, typed, uploading } = attachments;
  const has = drafts.length > 0 || typed[spot].trim() !== "";
  useUnsavedGuard(has && !pending, "Discard what you were adding?");

  function add() {
    const input = attachments.collect([spot]);
    if (!input || input.items.length === 0) return;
    save(() => addAttachmentsAction(requestId, input.items), "Added", close);
  }

  function cancel() {
    for (const draft of drafts) attachments.remove(draft);
    close();
  }

  return (
    <div className="flex flex-col gap-3">
      <SpotEditor spot={spot} attachments={attachments} fields={error?.fields} />
      <div className="flex gap-2">
        <button type="button" disabled={!has || pending || uploading} className={`${button()} min-h-11`} onClick={add}>
          {uploading ? "Adding your files…" : pending ? "Saving…" : "Add"}
        </button>
        <button type="button" disabled={pending} className={`${button({ variant: "ghost" })} min-h-11`} onClick={cancel}>
          Cancel
        </button>
      </div>
      {error && Object.keys(error.fields).length === 0 ? <ErrorBox>{error.message}</ErrorBox> : null}
    </div>
  );
}
