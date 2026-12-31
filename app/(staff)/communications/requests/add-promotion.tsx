"use client";

import { useState } from "react";
import { button } from "@/components/controls/styles";
import { ErrorBox } from "@/components/forms/form-messages";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { useSave } from "@/components/forms/use-save";
import type { RequestView } from "@/data/access/communications-answers";
import type { PlanInput } from "@/data/access/request-to-plan";
import { wouldLike } from "@/data/communications/request-words";
import { addPromotionAction } from "./actions";
import { PlanFields } from "./plan-fields";

/** Story 22.16: how big it is and where it goes, for a request that already has its yes. */
export function AddPromotion({ view, close }: { view: RequestView; close: () => void }) {
  const [value, setValue] = useState<PlanInput>(() => ({ level: 0, placeIds: [], when: view.answers.when === "none" ? "ongoing" : "event", date: view.answers.when === "none" ? view.today : "", weeks: "4" }));
  const { save, pending, error, fixed } = useSave();
  useUnsavedGuard(useChanged(value) && !pending, "Discard the promotion you were adding?");
  const liked = wouldLike(view.answers);
  return (
    <form
      noValidate
      aria-label="Add promotion"
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save(() => addPromotionAction(view.id, value), "Added", close);
      }}
    >
      {liked ? <p className="m-0 text-sm">Would like: {liked}.</p> : null}
      <PlanFields
        view={view}
        value={value}
        fields={error?.fields ?? {}}
        change={(patch, ...touched) => {
          fixed(...touched);
          setValue((was) => ({ ...was, ...patch }));
        }}
      />
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={`${button()} min-h-11`}>
          {pending ? "Saving…" : "Add promotion"}
        </button>
        <button type="button" disabled={pending} className={button({ variant: "ghost" })} onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
