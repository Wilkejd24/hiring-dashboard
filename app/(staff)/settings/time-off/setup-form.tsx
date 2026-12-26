"use client";

import { useState } from "react";
import { Callout } from "@/components/display/callout";
import { Card } from "@/components/display/card";
import { button, select } from "@/components/controls/styles";
import type { TimeOffSetup } from "@/data/access/time-off-setup";
import { useSave } from "../../communications/use-save";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { saveTimeOffSetupAction } from "./actions";

/** Stories 24.1 and 24.5: who answers requests. */
export function SetupForm({ setup }: { setup: TimeOffSetup }) {
  // Someone who can no longer sign in is not in the list: the box is empty until another is chosen.
  const saved = setup.approver?.active ? setup.approver.id : "";
  const [approverId, setApproverId] = useState(saved);
  const { save, pending, error, fixed } = useSave();
  const changed = approverId !== saved;
  useUnsavedGuard(changed && !pending, "Discard your changes to time off?");
  const left = setup.approver && !setup.approver.active ? setup.approver.name : null;
  const problem = error?.fields.approverId;
  return (
    <>
      {left ? (
        <Callout tone="warning" title={`${left} can no longer sign in`}>
          Requests wait until you choose someone. None is lost.
        </Callout>
      ) : null}
      <Card>
        <form
          className="flex max-w-[440px] flex-col gap-5"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save(() => saveTimeOffSetupAction({ approverId }), "Saved");
          }}
        >
          <div>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold">Who approves time off</span>
              <select
                className={select}
                value={approverId}
                aria-invalid={problem ? true : undefined}
                aria-describedby={`approver-line${problem ? " approver-error" : ""}`}
                onChange={(e) => {
                  setApproverId(e.target.value);
                  fixed("approverId");
                }}
              >
                <option value="">Choose someone</option>
                {setup.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <p id="approver-line" className="m-0 mt-1.5 text-sm text-text-muted">
              Says yes or no to everyone, and can read their notes. Their own time off counts as a yes.
            </p>
            <FieldError id="approver-error" message={problem} />
          </div>
          {error && Object.keys(error.fields).length === 0 ? <ErrorBox>{error.message}</ErrorBox> : null}
          <button type="submit" className={`${button()} self-start`} disabled={pending || (!changed && !left && setup.approver !== null)}>
            {pending ? "Saving…" : "Save"}
          </button>
          <p className="m-0 text-sm text-text-muted">{setup.approver ? "Requests that are waiting move to whoever you choose." : "Staff see nothing about time off until you save this."}</p>
        </form>
      </Card>
    </>
  );
}
