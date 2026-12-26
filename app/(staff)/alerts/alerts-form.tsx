"use client";

import { useActionState } from "react";
import type { AlertSettings } from "@/data/access/applicant-alerts";
import { ErrorBox } from "@/components/forms/form-messages";
import { secondaryButton } from "@/components/controls/styles";
import { submitKeepingText } from "@/components/forms/submit-keeping-text";
import { useFormChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { saveAlertsAction } from "./actions";

const choice = "flex min-h-8 items-center gap-2 text-base max-[759px]:min-h-11";

export function AlertsForm({ settings }: { settings: AlertSettings }) {
  const [state, action, pending] = useActionState(saveAlertsAction, null);
  const { ref, changed, onChange } = useFormChanged(state?.ok ? state : null);
  useUnsavedGuard(changed && !pending, "Discard your changes to these emails?");
  return (
    <form ref={ref} onChange={onChange} onSubmit={submitKeepingText(action)} data-testid="alerts-form" className="flex max-w-xl flex-col gap-4">
      <label className={choice}>
        <input type="checkbox" name="enabled" defaultChecked={settings.enabled} /> Email me about new applicants
      </label>
      {settings.roles.length ? (
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">Your roles</legend>
          {settings.roles.map((r) =>
            r.lead ? (
              <p key={r.roleId} className="min-h-8 text-base break-words">
                {r.title} <span className="text-sm text-text-muted">· You are the hiring lead, so you get these.</span>
              </p>
            ) : (
              <label key={r.roleId} className={`${choice} break-words`}>
                <input type="hidden" name="memberRole" value={r.roleId} />
                <input type="checkbox" name="on" value={r.roleId} defaultChecked={r.on} /> {r.title}
              </label>
            ),
          )}
        </fieldset>
      ) : null}
      <label className={choice}>
        <input type="checkbox" name="mentions" defaultChecked={settings.mentions} /> Email me when someone mentions me in a note
      </label>
      {state && !state.ok ? <ErrorBox>{state.error.message}</ErrorBox> : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={secondaryButton} disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        {state?.ok && !pending ? (
          <span role="status" className="text-sm text-text-muted">
            Saved.
          </span>
        ) : null}
      </div>
    </form>
  );
}
