"use client";

// "Start onboarding" (story 8.4): the template to copy.

import { useState } from "react";
import { startOnboardingAction } from "../roles/onboarding-actions";
import { StaffNote } from "@/components/onboarding/staff-note";
import { Dialog } from "@/components/dialogs/dialog";
import { FieldError } from "@/components/forms/form-messages";
import { inputClass } from "@/components/controls/styles";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { Actions, FormError, useSubmit } from "./dialog-parts";

/** E08-REQ-22, 23: pick a template; tasks that don't fit the role are left out. */
export function StartDialog({ open, onClose, applicationId, templates, firstName, hireName }: { hireName: string; open: boolean; onClose: () => void; applicationId: string; templates: { id: string; name: string; staffOwners: string[] }[]; firstName: string }) {
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const { error, pending, run, fields } = useSubmit("Onboarding started", onClose);
  useUnsavedGuard(useChanged(templateId) && !pending, "Discard the template you chose?");
  return (
    <Dialog open={open} onClose={() => (pending ? undefined : onClose())} title="Start onboarding" testId="onboarding-start-dialog">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (templateId) run(() => startOnboardingAction(applicationId, { templateId }));
        }}
      >
        {templates.length === 0 ? (
          <p className="text-base">No template is available. Add one in Settings → Onboarding first.</p>
        ) : (
          <>
            <label htmlFor="onboarding-template" className="mb-1 block text-sm font-semibold">
              Template
            </label>
            <select id="onboarding-template" className={inputClass} value={templateId} disabled={pending} onChange={(e) => setTemplateId(e.target.value)} aria-invalid={fields.templateId ? true : undefined}>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <FieldError id="onboarding-template-error" message={fields.templateId} />
            {templates.find((t) => t.id === templateId)?.staffOwners.map((name) => <StaffNote key={name} name={name} hire={hireName} />)}
            <p className="mt-2 text-sm text-text-muted">
              Copies the template&apos;s tasks onto {firstName}&apos;s checklist, each due on the start date plus its days. Tasks that don&apos;t apply to this role are left out, and a role that works with minors always gets a background check task. Changing the
              template later doesn&apos;t change this checklist.
            </p>
          </>
        )}
        <FormError error={error} />
        <Actions onClose={onClose} pending={pending} verb="Start onboarding" disabled={templates.length === 0} />
      </form>
    </Dialog>
  );
}
