"use client";

// The application form's first card: name, email, phone and mailing address.

import { EmailInput, PhoneInput } from "@/components/controls/contact-inputs";
import { US_STATES } from "@/data/core/us-states";
import { INTAKE_FIELDS } from "@/data/hiring/intake-form";
import { FieldError } from "@/components/assessments/field-error";
import { control as input, labelClass as label } from "@/components/assessments/field-styles";
import { section, sectionTitle } from "./application-section-styles";
import type { Fields } from "./check-application";
import { Required } from "./required-mark";

export function ContactDetailsSection({
  fields,
  blurred,
  setBlur,
  describedBy,
}: {
  fields: Fields;
  /** Messages from the checks made when the person leaves a field. */
  blurred: Fields;
  setBlur: (key: string) => (message: string | null) => void;
  /** The ids a field is described by: its hint, and its message when it has one. */
  describedBy: (key: string, hint?: string) => string | undefined;
}) {
  return (
    <section className={section} data-testid="apply-contact">
      <h2 id="contact-title" className={sectionTitle}>
        Contact details
      </h2>
      <div className="flex flex-col gap-4">
        {/* Hiring manager, 2026-12-16: first and last name collected separately. */}
        <div className="grid gap-4 min-[560px]:grid-cols-2">
          <div>
            <label htmlFor="apply-first-name" className={label}>
              First name
              <Required />
            </label>
            <input id="apply-first-name" name={INTAKE_FIELDS.firstName} type="text" autoComplete="given-name" required maxLength={60} className={input} aria-invalid={fields.firstName ? true : undefined} aria-describedby={describedBy("firstName")} />
            <FieldError id="firstName-error" message={fields.firstName} />
          </div>
          <div>
            <label htmlFor="apply-last-name" className={label}>
              Last name
              <Required />
            </label>
            <input id="apply-last-name" name={INTAKE_FIELDS.lastName} type="text" autoComplete="family-name" required maxLength={60} className={input} aria-invalid={fields.lastName ? true : undefined} aria-describedby={describedBy("lastName")} />
            <FieldError id="lastName-error" message={fields.lastName} />
          </div>
        </div>
        <div className="grid gap-4 min-[560px]:grid-cols-2">
          <div>
            <label htmlFor="apply-email" className={label}>
              Email address
              <Required />
            </label>
            <EmailInput id="apply-email" name={INTAKE_FIELDS.email} required maxLength={254} onCheck={setBlur("email")} className={input} aria-invalid={fields.email || blurred.email ? true : undefined} aria-describedby={describedBy("email")} />
            <FieldError id="email-error" message={fields.email ?? blurred.email} />
          </div>
          <div>
            <label htmlFor="apply-phone" className={label}>
              Phone
              <Required />
            </label>
            <PhoneInput id="apply-phone" name={INTAKE_FIELDS.phone} required onCheck={setBlur("phone")} className={input} aria-invalid={fields.phone || blurred.phone ? true : undefined} aria-describedby={describedBy("phone", "phone-hint")} />
            <p id="phone-hint" className="mt-1 text-sm text-text-muted">
              With area code.
            </p>
            <FieldError id="phone-error" message={fields.phone ?? blurred.phone} />
          </div>
        </div>
        <fieldset className="m-0 min-w-0 border-0 p-0" data-testid="apply-address">
          <legend className="mb-2 text-base font-semibold">
            Mailing address
            <Required />
          </legend>
          <div className="flex flex-col gap-4">
            <div>
              <label htmlFor="apply-address1" className={label}>
                Street address
                <Required />
              </label>
              <input id="apply-address1" name={INTAKE_FIELDS.addressLine1} type="text" autoComplete="address-line1" required maxLength={120} className={input} aria-invalid={fields.addressLine1 ? true : undefined} aria-describedby={describedBy("addressLine1")} />
              <FieldError id="addressLine1-error" message={fields.addressLine1} />
            </div>
            <div>
              <label htmlFor="apply-address2" className={label}>
                Apartment, suite or unit <span className="font-normal text-text-muted">(optional)</span>
              </label>
              <input id="apply-address2" name={INTAKE_FIELDS.addressLine2} type="text" autoComplete="address-line2" maxLength={120} className={input} aria-invalid={fields.addressLine2 ? true : undefined} aria-describedby={describedBy("addressLine2")} />
              <FieldError id="addressLine2-error" message={fields.addressLine2} />
            </div>
            <div className="grid gap-4 min-[560px]:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1fr)]">
              <div>
                <label htmlFor="apply-city" className={label}>
                  City
                  <Required />
                </label>
                <input id="apply-city" name={INTAKE_FIELDS.addressCity} type="text" autoComplete="address-level2" required maxLength={80} className={input} aria-invalid={fields.addressCity ? true : undefined} aria-describedby={describedBy("addressCity")} />
                <FieldError id="addressCity-error" message={fields.addressCity} />
              </div>
              <div>
                <label htmlFor="apply-state" className={label}>
                  State
                  <Required />
                </label>
                <select id="apply-state" name={INTAKE_FIELDS.addressState} autoComplete="address-level1" required defaultValue="" className={`${input} ui-select`} aria-invalid={fields.addressState ? true : undefined} aria-describedby={describedBy("addressState")}>
                  <option value="">Choose…</option>
                  {US_STATES.map(([code, name]) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
                </select>
                <FieldError id="addressState-error" message={fields.addressState} />
              </div>
              <div>
                <label htmlFor="apply-zip" className={label}>
                  ZIP code
                  <Required />
                </label>
                <input id="apply-zip" name={INTAKE_FIELDS.addressPostalCode} type="text" autoComplete="postal-code" inputMode="numeric" required maxLength={10} className={input} aria-invalid={fields.addressPostalCode ? true : undefined} aria-describedby={describedBy("addressPostalCode")} />
                <FieldError id="addressPostalCode-error" message={fields.addressPostalCode} />
              </div>
            </div>
          </div>
        </fieldset>
      </div>
    </section>
  );
}
