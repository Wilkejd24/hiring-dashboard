"use client";

import { Fragment, useRef, useState } from "react";
import { OlderCopyNote, RestoredNote, useKeptChanges } from "@/components/unsaved-work/kept-changes";
import { SaveProblemText, saveProblem, type SaveProblem } from "@/components/unsaved-work/save-problem";
import { updateRolePublicAction } from "../../role-actions";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { DescriptionEditor, FormattingHelp } from "./description-editor";
import { useReportDirty, useStepSaver } from "./setup-steps";
import { payText, read, snapshot, type Listing } from "./listing-values";
import { JobListingFields } from "./job-listing-fields";
import { CandidateProfileField } from "./candidate-profile-field";
import { ApplyByAndPayFields } from "./apply-by-and-pay-fields";

/**
 * E04-REQ-01, E07-REQ-124, E11-REQ-05: "Take applications online", the job
 * listing fields (department or ministry area, location, employment type) and
 * the public description shown on /jobs, saved by the Application step's Save
 * and continue.
 */
export function OnlineApplicationsForm({
  role,
  roleSavedAt,
  profileLink,
  suggestions = { departments: [], locations: [] },
  writtenHook = null,
}: {
  role: {
    id: string;
    publicDescription: string | null;
    takesApplications: boolean;
    department: string | null;
    location: string | null;
    employmentType: string | null;
    listingHook: string | null;
    cardPhoto: string | null;
    applyBy: string | null;
    payMin: number | null;
    payMax: number | null;
    payUnit: string | null;
    profileFile: string | null;
  };
  roleSavedAt: number;
  /** The permanent address that forwards to the candidate profile file. */
  profileLink: string;
  /** The AI-written line `/jobs` shows while the hook field is empty. */
  writtenHook?: string | null;
  /** E11-REQ-05: values already used on roles, offered as suggestions. */
  suggestions?: { departments: string[]; locations: string[] };
}) {
  const form = useRef<HTMLFormElement>(null);
  const initial: Listing = {
    takesApplications: role.takesApplications,
    publicDescription: role.publicDescription ?? "",
    department: role.department ?? "",
    location: role.location ?? "",
    employmentType: role.employmentType ?? "",
    listingHook: role.listingHook ?? "",
    cardPhoto: role.cardPhoto ?? "",
    applyBy: role.applyBy ?? "",
    payMin: payText(role.payMin),
    payMax: payText(role.payMax),
    payUnit: role.payUnit ?? "",
    profileFile: role.profileFile ?? "",
  };
  const savedRef = useRef(JSON.stringify(initial));
  // The fields' starting values; a restore or discard swaps them and remounts the fields (`generation`).
  const [values, setValues] = useState<Listing>(initial);
  const [generation, setGeneration] = useState(0);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | SaveProblem | null>(null);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty, "Discard your unsaved changes?");
  useReportDirty(dirty);
  function checkDirty() {
    const formData = new FormData(form.current!);
    setValues(read(formData));
    setDirty(snapshot(formData) !== savedRef.current);
  }
  // Unsaved listing text is kept on this device until it saves (a failed save, a reload, an app update).
  const kept = useKeptChanges<Listing>({
    key: `role:${role.id}:online`,
    roleSavedAt,
    value: values,
    dirty,
    restore: (draft, apply) => {
      if (!draft || typeof draft !== "object") return false;
      // Only known fields of the right type; anything else keeps its saved value.
      const next = { ...initial };
      for (const name of Object.keys(initial) as (keyof Listing)[]) {
        const kept = (draft as Record<string, unknown>)[name];
        if (typeof kept === typeof initial[name]) (next as Record<string, unknown>)[name] = kept;
      }
      if (JSON.stringify(next) === savedRef.current) return false;
      if (!apply) return true;
      setValues(next);
      setGeneration((g) => g + 1);
      setDirty(true);
      return true;
    },
  });

  useStepSaver("online", async () => {
    const formData = new FormData(form.current!);
    const now = snapshot(formData);
    if (now === savedRef.current) return true;
    setFields({});
    setFormError(null);
    let result;
    try {
      result = await updateRolePublicAction(null, formData);
    } catch (error) {
      setFormError(saveProblem(error));
      return false;
    }
    if (result?.ok) {
      savedRef.current = now;
      setDirty(false);
      return true;
    }
    if (result && !result.ok) {
      setFields(result.error.fields ?? {});
      if (!result.error.fields) setFormError(result.error.message);
    }
    return false;
  });

  const describedBy = (key: string) => (fields[key] ? `role-${key}-error` : undefined);

  return (
    <form ref={form} onChange={checkDirty} onSubmit={(e) => e.preventDefault()} noValidate data-testid="online-applications-form">
      {kept.restored ? (
        <RestoredNote
          onDiscard={() => {
            kept.discard();
            setFormError(null);
            setFields({});
            setValues(JSON.parse(savedRef.current) as Listing);
            setGeneration((g) => g + 1);
            setDirty(false);
          }}
        />
      ) : null}
      <OlderCopyNote kept={kept} />
      <input type="hidden" name="roleId" value={role.id} />
      <Fragment key={generation}>
      <label className="flex items-center gap-2 text-base">
        <input type="checkbox" name="takesApplications" defaultChecked={values.takesApplications} /> Take applications online
      </label>

      <JobListingFields values={values} fields={fields} describedBy={describedBy} suggestions={suggestions} writtenHook={writtenHook} />

      <ApplyByAndPayFields values={values} fields={fields} describedBy={describedBy} />

      <CandidateProfileField values={values} fields={fields} permanentLink={profileLink} />

      <label htmlFor="role-public-description" className="mb-1 mt-4 block text-sm font-semibold">
        Public description
      </label>
      <DescriptionEditor
        defaultValue={values.publicDescription}
        invalid={Boolean(fields.publicDescription)}
        describedBy={fields.publicDescription ? "role-public-description-error" : "role-public-description-hint"}
      />
      <FormattingHelp />
      <p id="role-public-description-hint" className="mt-1 text-sm text-text-muted">
        Markdown formatting is supported. Anyone can read this on the jobs page.
      </p>
      <FieldError id="role-public-description-error" message={fields.publicDescription} />
      </Fragment>
      {formError ? (
        <div className="mt-3">
          <ErrorBox>{typeof formError === "string" ? formError : <SaveProblemText problem={formError} />}</ErrorBox>
        </div>
      ) : null}
    </form>
  );
}
