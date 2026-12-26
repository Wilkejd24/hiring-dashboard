/** The optional "Apply by" date and "Pay" range of the job listing. */
import { PAY_UNITS } from "@/data/hiring/model";
import { FieldError } from "@/components/forms/form-messages";
import { inputClass } from "@/components/controls/styles";
import type { Listing } from "./listing-values";

export function ApplyByAndPayFields({
  values,
  fields,
  describedBy,
}: {
  values: Listing;
  fields: Record<string, string>;
  describedBy: (key: string) => string | undefined;
}) {
  return (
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
  );
}
