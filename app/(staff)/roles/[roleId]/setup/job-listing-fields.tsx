/** The "Job listing" fields: department, location, employment type, one-line hook and card photo. */
import { CARD_PHOTOS } from "@/data/hiring/card-photos";
import { EMPLOYMENT_TYPES, LISTING_FIELD_MAX_LENGTH, LISTING_HOOK_MAX_LENGTH } from "@/data/hiring/model";
import { FieldError } from "@/components/forms/form-messages";
import { inputClass } from "@/components/controls/styles";
import type { Listing } from "./listing-values";

export function JobListingFields({
  values,
  fields,
  describedBy,
  suggestions,
  writtenHook,
}: {
  values: Listing;
  fields: Record<string, string>;
  describedBy: (key: string) => string | undefined;
  suggestions: { departments: string[]; locations: string[] };
  writtenHook: string | null;
}) {
  return (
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
  );
}
