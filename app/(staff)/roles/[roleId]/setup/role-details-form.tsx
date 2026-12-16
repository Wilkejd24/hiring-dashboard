"use client";

import { useRef, useState } from "react";
import { updateRoleAction } from "../../actions";
import { ErrorBox, FieldError, inputClass, useUnsavedGuard } from "../../ui";
import { useStepSaver } from "./setup-steps";

/** Step 1 (E07-REQ-119): title and flags. Saved by the step's Save and continue through `updateRoleAction`; no new setup version. */
export function RoleDetailsForm({ role }: { role: { id: string; title: string; ministerial: boolean; worksWithMinors: boolean } }) {
  const form = useRef<HTMLFormElement>(null);
  const savedRef = useRef(JSON.stringify([role.title, role.ministerial, role.worksWithMinors]));
  const [fields, setFields] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty, "Discard your unsaved changes?");
  function checkDirty() {
    const formData = new FormData(form.current!);
    setDirty(JSON.stringify([formData.get("title"), formData.get("ministerial") === "on", formData.get("worksWithMinors") === "on"]) !== savedRef.current);
  }

  const submit = useStepSaver("details", async () => {
    const formData = new FormData(form.current!);
    const now = JSON.stringify([formData.get("title"), formData.get("ministerial") === "on", formData.get("worksWithMinors") === "on"]);
    if (now === savedRef.current) return true;
    setFields({});
    setFormError(null);
    let result;
    try {
      result = await updateRoleAction(null, formData);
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
    <form
      ref={form}
      onChange={checkDirty}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      noValidate
    >
      <input type="hidden" name="roleId" value={role.id} />
      <label htmlFor="role-title" className="mb-1 block text-sm font-semibold">
        Title
      </label>
      <input
        id="role-title"
        name="title"
        type="text"
        defaultValue={role.title}
        aria-invalid={fields.title ? true : undefined}
        aria-describedby={fields.title ? "role-title-error" : undefined}
        className={inputClass}
      />
      <FieldError id="role-title-error" message={fields.title} />
      <fieldset className="mt-3">
        <legend className="mb-1 text-sm font-semibold">This role is</legend>
        <label className="flex items-center gap-2 text-base">
          <input type="checkbox" name="ministerial" defaultChecked={role.ministerial} /> Ministerial
        </label>
        <label className="flex items-center gap-2 text-base">
          <input type="checkbox" name="worksWithMinors" defaultChecked={role.worksWithMinors} /> Works with minors
        </label>
      </fieldset>
      <p className="mt-1 text-sm text-text-muted">Works-with-minors roles get a background-check checklist on each profile; no one is marked hired until it is cleared.</p>
      {formError ? (
        <div className="mt-3">
          <ErrorBox>{formError}</ErrorBox>
        </div>
      ) : null}
    </form>
  );
}
