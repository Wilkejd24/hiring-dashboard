"use client";

import { useRef, useState } from "react";
import { PUBLIC_DESCRIPTION_MAX_LENGTH } from "@/src/hiring/model";
import { updateRolePublicAction } from "../../actions";
import { ErrorBox, FieldError, inputClass, useUnsavedGuard } from "../../ui";
import { useStepSaver } from "./setup-steps";

/** E04-REQ-01, E07-REQ-124: "Take applications online" and the public description shown on /jobs, saved by the Application step's Save and continue. */
export function OnlineApplicationsForm({
  role,
}: {
  role: { id: string; publicDescription: string | null; takesApplications: boolean };
}) {
  const form = useRef<HTMLFormElement>(null);
  const savedRef = useRef(JSON.stringify([role.takesApplications, role.publicDescription ?? ""]));
  const [fields, setFields] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty, "Discard your unsaved changes?");
  function checkDirty() {
    const formData = new FormData(form.current!);
    setDirty(JSON.stringify([formData.get("takesApplications") === "on", formData.get("publicDescription") ?? ""]) !== savedRef.current);
  }

  useStepSaver("online", async () => {
    const formData = new FormData(form.current!);
    const now = JSON.stringify([formData.get("takesApplications") === "on", formData.get("publicDescription") ?? ""]);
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

  return (
    <form ref={form} onChange={checkDirty} onSubmit={(e) => e.preventDefault()} noValidate data-testid="online-applications-form">
      <input type="hidden" name="roleId" value={role.id} />
      <label className="flex items-center gap-2 text-base">
        <input type="checkbox" name="takesApplications" defaultChecked={role.takesApplications} /> Take applications online
      </label>
      <label htmlFor="role-public-description" className="mb-1 mt-3 block text-sm font-semibold">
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
