"use client";

import { useState } from "react";
import { Plus } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import { JOB_NAMES, type JobKind } from "@/data/communications/request";
import { ErrorBox } from "@/components/forms/form-messages";
import { useSave } from "@/components/forms/use-save";
import { addJobAction } from "./actions";

/** Something more to make for a request that has its yes. It starts with the person adding it. */
export function AddJob({ requestId, kinds }: { requestId: string; kinds: JobKind[] }) {
  const [open, setOpen] = useState(false);
  const { save, pending, error } = useSave();
  if (kinds.length === 0) return null;
  if (!open)
    return (
      <button type="button" className={`${button({ variant: "secondary" })} self-start`} onClick={() => setOpen(true)}>
        <Plus size={16} />
        Add to this
      </button>
    );
  return (
    <div role="group" aria-label="What to add" className="flex flex-wrap items-center gap-2">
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
