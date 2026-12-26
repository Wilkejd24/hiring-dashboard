"use client";

import { button } from "@/components/controls/styles";
import { ErrorBox } from "@/components/forms/form-messages";
import { markReadyAction } from "./actions";
import { useSave } from "@/components/forms/use-save";

/** Marks one line of This week ready, in every place it stands for. */
export function ReadyButton({ places, of }: { places: { id: string; version: number }[]; of: string }) {
  const { save, pending, error } = useSave();
  return (
    <>
      <button type="button" disabled={pending} className={`${button({ variant: "secondary", size: "sm" })} min-h-11`} onClick={() => save(() => markReadyAction(places), "Marked ready")}>
        Mark ready
        <span className="sr-only">: {of}</span>
      </button>
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
    </>
  );
}
