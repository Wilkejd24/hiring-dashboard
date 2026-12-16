"use client";

import { useRef, useState } from "react";
import { EMPLOYMENT_TYPES, LISTING_FIELD_MAX_LENGTH, PUBLIC_DESCRIPTION_MAX_LENGTH } from "@/src/hiring/model";
import { updateRolePublicAction } from "../../actions";
import { ErrorBox, FieldError, inputClass, useUnsavedGuard } from "../../ui";
import { useStepSaver } from "./setup-steps";

/** The saved values of the card, as one comparable string (dirty check and "nothing changed" check). */
function snapshot(formData: FormData): string {
  return JSON.stringify([
    formData.get("takesApplications") === "on",
    formData.get("publicDescription") ?? "",
    formData.get("department") ?? "",
    formData.get("location") ?? "",
    formData.get("employmentType") ?? "",
  ]);
}

/**
 * E04-REQ-01, E07-REQ-124, E11-REQ-05: "Take applications online", the job
 * listing fields (department or ministry area, location, employment type) and
 * the public description shown on /jobs, saved by the Application step's Save
 * and continue.
 */
export function OnlineApplicationsForm({
  role,
  suggestions = { departments: [], locations: [] },
}: {
  role: {
    id: string;
    publicDescription: string | null;
    takesApplications: boolean;
    department: string | null;
    location: string | null;
    employmentType: string | null;
  };
  /** E11-REQ-05: values already used on roles, offered as suggestions. */
  suggestions?: { departments: string[]; locations: string[] };
}) {
  const form = useRef<HTMLFormElement>(null);
  const savedRef = useRef(
    JSON.stringify([role.takesApplications, role.publicDescription ?? "", role.department ?? "", role.location ?? "", role.employmentType ?? ""]),
  );
  const [fields, setFields] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty, "Discard your unsaved changes?");
  function checkDirty() {
    setDirty(snapshot(new FormData(form.current!)) !== savedRef.current);
  }

  useStepSaver("online", async () => {
    const formData = new FormData(form.current!);
    const now = snapshot(formData);
    if (now === savedRef.current) return true;
    setFields({});
    setFormError(null);
    let result;
    try {
      result = await updateRolePublicAction(null, formData);
    } catch {
      setFormError("Couldn't save. Check your connection and try again.");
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
      <input type="hidden" name="roleId" value={role.id} />
      <label className="flex items-center gap-2 text-base">
        <input type="checkbox" name="takesApplications" defaultChecked={role.takesApplications} /> Take applications online
      </label>

      <fieldset className="m-0 mt-4 min-w-0 border-0 p-0" data-testid="job-listing-fields" aria-describedby="role-listing-hint">
        <legend className="text-base font-semibold">Job listing</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="role-department" className="mb-1 block text-sm font-semibold">
              Department or ministry area
            </label>
            <input
              id="role-department"
              name="department"
              type="text"
              list="role-department-options"
              maxLength={LISTING_FIELD_MAX_LENGTH}
              autoComplete="off"
              defaultValue={role.department ?? ""}
              aria-invalid={fields.department ? true : undefined}
              aria-describedby={describedBy("department")}
              className={inputClass}
            />
            <datalist id="role-department-options">
              {suggestions.departments.map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
            <FieldError id="role-department-error" message={fields.department} />
          </div>
          <div>
            <label htmlFor="role-location" className="mb-1 block text-sm font-semibold">
              Location
            </label>
            <input
              id="role-location"
              name="location"
              type="text"
              list="role-location-options"
              maxLength={LISTING_FIELD_MAX_LENGTH}
              autoComplete="off"
              defaultValue={role.location ?? ""}
              aria-invalid={fields.location ? true : undefined}
              aria-describedby={describedBy("location")}
              className={inputClass}
            />
            <datalist id="role-location-options">
              {suggestions.locations.map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
            <FieldError id="role-location-error" message={fields.location} />
          </div>
          <div>
            <label htmlFor="role-employment-type" className="mb-1 block text-sm font-semibold">
              Employment type
            </label>
            <select
              id="role-employment-type"
              name="employmentType"
              defaultValue={role.employmentType ?? ""}
              aria-invalid={fields.employmentType ? true : undefined}
              aria-describedby={describedBy("employmentType")}
              className={inputClass}
            >
              <option value="">Not set</option>
              {EMPLOYMENT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <FieldError id="role-employmentType-error" message={fields.employmentType} />
          </div>
        </div>
        <p id="role-listing-hint" className="mt-1 text-sm text-text-muted">
          Shown on the jobs page. Leave blank to hide.
        </p>
      </fieldset>

      <label htmlFor="role-public-description" className="mb-1 mt-4 block text-sm font-semibold">
        Public description
      </label>
      <textarea
        id="role-public-description"
        name="publicDescription"
        rows={8}
        maxLength={PUBLIC_DESCRIPTION_MAX_LENGTH}
        defaultValue={role.publicDescription ?? ""}
        aria-invalid={fields.publicDescription ? true : undefined}
        aria-describedby={fields.publicDescription ? "role-public-description-error" : "role-public-description-hint"}
        className={inputClass}
      />
      <p id="role-public-description-hint" className="mt-1 text-sm text-text-muted">
        Plain text; line breaks are kept. Anyone can read it on the jobs page.
      </p>
      <FieldError id="role-public-description-error" message={fields.publicDescription} />
      {formError ? (
        <div className="mt-3">
          <ErrorBox>{formError}</ErrorBox>
        </div>
      ) : null}
    </form>
  );
}
