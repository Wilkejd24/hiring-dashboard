"use client";

import { Fragment, useRef, useState } from "react";
import { CARD_PHOTOS } from "@/src/hiring/card-photos";
import { EMPLOYMENT_TYPES, LISTING_FIELD_MAX_LENGTH, LISTING_HOOK_MAX_LENGTH, PAY_UNITS } from "@/src/hiring/model";
import { OlderCopyNote, RestoredNote, SaveProblemText, saveProblem, useKeptChanges, type SaveProblem } from "../../../kept-changes";
import { updateRolePublicAction } from "../../actions";
import { ErrorBox, FieldError, inputClass, useUnsavedGuard } from "../../ui";
import { DescriptionEditor, FormattingHelp } from "./description-editor";
import { useReportDirty, useStepSaver } from "./setup-steps";

/** The card's fields as the form holds them. */
type Listing = {
  takesApplications: boolean;
  publicDescription: string;
  department: string;
  location: string;
  employmentType: string;
  listingHook: string;
  cardPhoto: string;
  applyBy: string;
  payMin: string;
  payMax: string;
  payUnit: string;
};

function read(formData: FormData): Listing {
  const text = (name: string) => String(formData.get(name) ?? "");
  return {
    takesApplications: formData.get("takesApplications") === "on",
    publicDescription: text("publicDescription"),
    department: text("department"),
    location: text("location"),
    employmentType: text("employmentType"),
    listingHook: text("listingHook"),
    cardPhoto: text("cardPhoto"),
    applyBy: text("applyBy"),
    payMin: text("payMin"),
    payMax: text("payMax"),
    payUnit: text("payUnit"),
  };
}

/** The saved values of the card, as one comparable string (dirty check and "nothing changed" check). */
function snapshot(formData: FormData): string {
  return JSON.stringify(read(formData));
}

/** An amount as the form shows it: whole dollars bare, otherwise two decimals; blank when unset. */
function payText(value: number | null): string {
  return value == null ? "" : Number.isInteger(value) ? String(value) : value.toFixed(2);
}

/**
 * E04-REQ-01, E07-REQ-124, E11-REQ-05: "Take applications online", the job
 * listing fields (department or ministry area, location, employment type) and
 * the public description shown on /jobs, saved by the Application step's Save
 * and continue.
 */
export function OnlineApplicationsForm({
  role,
  roleSavedAt,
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
  };
  roleSavedAt: number;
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

      <fieldset className="m-0 mt-4 min-w-0 border-0 p-0" data-testid="job-listing-fields" aria-describedby="role-listing-hint">
        <legend className="text-base font-semibold">Job listing</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="role-department" className="mb-1 block text-sm font-semibold">
              Department
            </label>
            <input
              id="role-department"
              name="department"
              type="text"
              list="role-department-options"
              maxLength={LISTING_FIELD_MAX_LENGTH}
              autoComplete="off"
              defaultValue={values.department}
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
              defaultValue={values.location}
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
              defaultValue={values.employmentType}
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
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label htmlFor="role-listing-hook" className="mb-1 block text-sm font-semibold">
              One-line hook
            </label>
            <input
              id="role-listing-hook"
              name="listingHook"
              type="text"
              maxLength={LISTING_HOOK_MAX_LENGTH}
              autoComplete="off"
              defaultValue={values.listingHook}
              placeholder={writtenHook ?? undefined}
              aria-invalid={fields.listingHook ? true : undefined}
              aria-describedby={[fields.listingHook && "role-listingHook-error", writtenHook && "role-listing-hook-ai", "role-listing-hook-hint"].filter(Boolean).join(" ")}
              className={`${inputClass} peer`}
            />
            {writtenHook ? (
              <p id="role-listing-hook-ai" className="mt-1 hidden text-sm text-text-muted peer-placeholder-shown:block" data-testid="listing-hook-ai">
                Claude wrote this line. Type your own to replace it.
              </p>
            ) : null}
            <p id="role-listing-hook-hint" className="mt-1 text-sm text-text-muted">
              Under the title on the role&apos;s card, up to {LISTING_HOOK_MAX_LENGTH} characters.
            </p>
            <FieldError id="role-listingHook-error" message={fields.listingHook} />
          </div>
          <div>
            <label htmlFor="role-card-photo" className="mb-1 block text-sm font-semibold">
              Card photo
            </label>
            <select
              id="role-card-photo"
              name="cardPhoto"
              defaultValue={values.cardPhoto}
              aria-invalid={fields.cardPhoto ? true : undefined}
              aria-describedby={describedBy("cardPhoto")}
              className={inputClass}
            >
              <option value="">Chosen for you</option>
              {CARD_PHOTOS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
            {values.cardPhoto ? (
              // eslint-disable-next-line @next/next/no-img-element -- a small built-in static file
              <img src={`/careers/${values.cardPhoto}.webp`} alt="" width={160} height={107} className="mt-2 h-[107px] w-40 rounded-(--radius) object-cover" />
            ) : null}
            <FieldError id="role-cardPhoto-error" message={fields.cardPhoto} />
          </div>
        </div>
      </fieldset>

      <div className="mt-4 grid gap-4 min-[760px]:grid-cols-2" data-testid="apply-by-and-pay">
        <div>
          <label htmlFor="role-apply-by" className="mb-1 block text-sm font-semibold">
            Apply by (optional)
          </label>
          <input
            id="role-apply-by"
            name="applyBy"
            type="date"
            defaultValue={values.applyBy}
            aria-invalid={fields.applyBy ? true : undefined}
            aria-describedby={fields.applyBy ? "role-applyBy-error role-apply-by-hint" : "role-apply-by-hint"}
            className={inputClass}
          />
          <p id="role-apply-by-hint" className="mt-1 text-sm text-text-muted">
            The job leaves the public pages after this day. The role stays Open here.
          </p>
          <FieldError id="role-applyBy-error" message={fields.applyBy} />
        </div>
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-1 block text-sm font-semibold">Pay (optional)</legend>
          <div className="grid grid-cols-2 gap-3 max-[759px]:grid-cols-1 min-[760px]:grid-cols-[1fr_1fr_1fr]">
            <div>
              <label htmlFor="role-pay-min" className="mb-1 block text-sm text-text-muted">
                From
              </label>
              <div className="relative">
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-text-muted">
                  $
                </span>
                <input
                  id="role-pay-min"
                  name="payMin"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  defaultValue={values.payMin}
                  aria-invalid={fields.payMin ? true : undefined}
                  aria-describedby={describedBy("payMin")}
                  className={`${inputClass} pl-7`}
                />
              </div>
              <FieldError id="role-payMin-error" message={fields.payMin} />
            </div>
            <div>
              <label htmlFor="role-pay-max" className="mb-1 block text-sm text-text-muted">
                To (optional)
              </label>
              <div className="relative">
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-text-muted">
                  $
                </span>
                <input
                  id="role-pay-max"
                  name="payMax"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  defaultValue={values.payMax}
                  aria-invalid={fields.payMax ? true : undefined}
                  aria-describedby={describedBy("payMax")}
                  className={`${inputClass} pl-7`}
                />
              </div>
              <FieldError id="role-payMax-error" message={fields.payMax} />
            </div>
            <div className="max-[759px]:col-span-1">
              <label htmlFor="role-pay-unit" className="mb-1 block text-sm text-text-muted">
                Unit
              </label>
              <select
                id="role-pay-unit"
                name="payUnit"
                defaultValue={values.payUnit}
                aria-invalid={fields.payUnit ? true : undefined}
                aria-describedby={describedBy("payUnit")}
                className={inputClass}
              >
                <option value="">Not set</option>
                {PAY_UNITS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
              <FieldError id="role-payUnit-error" message={fields.payUnit} />
            </div>
          </div>
        </fieldset>
      </div>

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
