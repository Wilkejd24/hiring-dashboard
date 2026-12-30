"use client";

// "Start onboarding" (story 8.4): the template to copy.

import { useState } from "react";
import type { OnboardingView } from "@/data/hiring/onboarding-view";
import { DEFAULT_ANSWERS, type FitAnswers } from "@/data/hiring/onboarding-fits";
import { FitCount, FitQuestions } from "./fit-questions";
import { startOnboardingAction } from "../roles/onboarding-actions";
import { StaffNote } from "@/components/onboarding/staff-note";
import { Dialog } from "@/components/dialogs/dialog";
import { FieldError } from "@/components/forms/form-messages";
import { inputClass } from "@/components/controls/styles";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { Actions, FormError, useSubmit } from "./dialog-parts";

/** E08-REQ-22, 23: pick a template; tasks that don't fit the role are left out. */
export function StartDialog({ open, onClose, applicationId, templates, firstName, hireName, worksWithMinors }: { hireName: string; open: boolean; onClose: () => void; applicationId: string; templates: OnboardingView["templates"]; firstName: string; worksWithMinors: boolean }) {
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const { error, pending, run, fields } = useSubmit("Onboarding started", onClose);
  const [answers, setAnswers] = useState<FitAnswers>(DEFAULT_ANSWERS);
  useUnsavedGuard(useChanged({ templateId, answers }) && !pending, "Discard what you chose?");
  const chosen = templates.find((t) => t.id === templateId);
  // Story 26.9: asked only when the template has steps that are only for some.
  const asks = chosen?.steps.some((s) => s.onlyFor.length > 0) ?? false;
  return (
    <Dialog open={open} onClose={() => (pending ? undefined : onClose())} title="Start onboarding" testId="onboarding-start-dialog">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (templateId) run(() => startOnboardingAction(applicationId, { templateId, fits: asks ? answers : null }));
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
            {chosen?.staffOwners.map((name) => <StaffNote key={name} name={name} hire={hireName} />)}
            {asks && chosen ? (
              <>
                <FitQuestions firstName={firstName} answers={answers} disabled={pending} onChange={setAnswers} />
                <FitCount firstName={firstName} steps={chosen.steps} answers={answers} worksWithMinors={worksWithMinors} />
                <FieldError id="onboarding-fits-error" message={fields.fits} />
              </>
            ) : null}
            <p className="mt-2 text-sm text-text-muted">
              Copies the template&apos;s tasks onto {firstName}&apos;s checklist, each due on the start date plus its days. Tasks that don&apos;t apply are left out, and a role that works with minors always gets a background check task. Changing the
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
