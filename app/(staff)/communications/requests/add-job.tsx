"use client";

import { useState } from "react";
import { Plus } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import type { RequestView } from "@/data/access/communications-answers";
import { JOB_NAMES, NEED_LABELS, type JobKind } from "@/data/communications/request";
import { ErrorBox } from "@/components/forms/form-messages";
import { useSave } from "@/components/forms/use-save";
import { addJobAction } from "./actions";
import { AddPromotion } from "./add-promotion";

/** Something more to make for a request that has its yes. It starts with the person adding it. */
export function AddJob({ view, kinds }: { view: RequestView; kinds: JobKind[] }) {
  const requestId = view.id;
  const [open, setOpen] = useState(false);
  const { save, pending, error } = useSave();
  const [promoting, setPromoting] = useState(false);
  if (kinds.length === 0 && !view.promoting) return null;
  if (promoting && view.promoting) return <AddPromotion view={view} close={() => setPromoting(false)} />;
  if (!open)
    return (
      <button type="button" className={`${button({ variant: "secondary" })} self-start`} onClick={() => setOpen(true)}>
        <Plus size={16} />
        Add to this
      </button>
    );
  return (
    <div role="group" aria-label="What to add" className="flex flex-wrap items-center gap-2">
      {view.promoting ? (
        <button type="button" disabled={pending} className={button({ variant: "secondary" })} onClick={() => setPromoting(true)}>
          {NEED_LABELS.tell}
        </button>
      ) : null}
      {kinds.map((kind) => (
        <button key={kind} type="button" disabled={pending} className={button({ variant: "secondary" })} onClick={() => save(() => addJobAction(requestId, kind), "Added", () => setOpen(false))}>
          {JOB_NAMES[kind]}
        </button>
      ))}
      <button type="button" disabled={pending} className={button({ variant: "ghost" })} onClick={() => setOpen(false)}>
        Cancel
      </button>
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
    </div>
  );
}
