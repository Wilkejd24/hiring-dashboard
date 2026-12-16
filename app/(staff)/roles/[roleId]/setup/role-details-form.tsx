"use client";

import { useRef, useState } from "react";
import { RestoredNote, SaveProblemText, saveProblem, useKeptChanges, type SaveProblem } from "../../../kept-changes";
import { updateRoleAction } from "../../actions";
import { ErrorBox, FieldError, inputClass, useUnsavedGuard } from "../../ui";
import { useStepSaver } from "./setup-steps";

type Details = { title: string; ministerial: boolean; worksWithMinors: boolean };

function read(form: HTMLFormElement): Details {
  const formData = new FormData(form);
  return { title: String(formData.get("title") ?? ""), ministerial: formData.get("ministerial") === "on", worksWithMinors: formData.get("worksWithMinors") === "on" };
}

/** Step 1 (E07-REQ-119): title and flags. Saved by the step's Save and continue through `updateRoleAction`; no new setup version. */
export function RoleDetailsForm({ role }: { role: { id: string; title: string; ministerial: boolean; worksWithMinors: boolean } }) {
  const form = useRef<HTMLFormElement>(null);
  const initial: Details = { title: role.title, ministerial: role.ministerial, worksWithMinors: role.worksWithMinors };
  const savedRef = useRef(JSON.stringify(initial));
  // The fields' starting values; a restore or discard swaps them and remounts the fields (`generation`).
  const [values, setValues] = useState<Details>(initial);
  const [generation, setGeneration] = useState(0);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | SaveProblem | null>(null);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty, "Discard your unsaved changes?");
  function checkDirty() {
    const now = read(form.current!);
    setValues(now);
    setDirty(JSON.stringify(now) !== savedRef.current);
  }
  const kept = useKeptChanges<Details>({
    key: `role:${role.id}:details`,
    value: values,
    dirty,
    restore: (draft) => {
      if (!draft || typeof draft.title !== "string" || typeof draft.ministerial !== "boolean" || typeof draft.worksWithMinors !== "boolean") return false;
      const next: Details = { title: draft.title, ministerial: draft.ministerial, worksWithMinors: draft.worksWithMinors };
      if (JSON.stringify(next) === savedRef.current) return false;
      setValues(next);
      setGeneration((g) => g + 1);
      setDirty(true);
      return true;
    },
  });

  const submit = useStepSaver("details", async () => {
    const formData = new FormData(form.current!);
    const now = JSON.stringify(read(form.current!));
    if (now === savedRef.current) return true;
    setFields({});
    setFormError(null);
    let result;
    try {
      result = await updateRoleAction(null, formData);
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
      {kept.restored ? (
        <RestoredNote
          onDiscard={() => {
            kept.discard();
            setFormError(null);
            setFields({});
            setValues(JSON.parse(savedRef.current) as Details);
            setGeneration((g) => g + 1);
            setDirty(false);
          }}
        />
      ) : null}
      <input type="hidden" name="roleId" value={role.id} />
      <label htmlFor="role-title" className="mb-1 block text-sm font-semibold">
        Title
      </label>
      <input
        key={`title-${generation}`}
        id="role-title"
        name="title"
        type="text"
        defaultValue={values.title}
        aria-invalid={fields.title ? true : undefined}
        aria-describedby={fields.title ? "role-title-error" : undefined}
        className={inputClass}
      />
      <FieldError id="role-title-error" message={fields.title} />
      <fieldset className="mt-3" key={`flags-${generation}`}>
        <legend className="mb-1 text-sm font-semibold">This role is</legend>
        <label className="flex items-center gap-2 text-base">
          <input type="checkbox" name="ministerial" defaultChecked={values.ministerial} /> Ministerial
        </label>
        <label className="flex items-center gap-2 text-base">
          <input type="checkbox" name="worksWithMinors" defaultChecked={values.worksWithMinors} /> Works with minors
        </label>
      </fieldset>
      <p className="mt-1 text-sm text-text-muted">Works-with-minors roles get a background-check checklist on each profile; no one is marked hired until it is cleared.</p>
      {formError ? (
        <div className="mt-3">
          <ErrorBox>{typeof formError === "string" ? formError : <SaveProblemText problem={formError} />}</ErrorBox>
        </div>
      ) : null}
    </form>
  );
}
