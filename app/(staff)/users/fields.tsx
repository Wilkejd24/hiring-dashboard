import { appRoleLabel, appRoles, type AppRole } from "@/src/identity/permissions";

export const inputClass = "rounded-md border border-espresso/40 bg-white px-3 py-2 text-base text-charcoal";

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="border-l-4 border-clay pl-2 text-sm font-semibold text-charcoal">
      {message}
    </p>
  );
}

export function RoleSelect({ id, defaultValue, error }: { id: string; defaultValue: AppRole; error?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="eyebrow">
        App role
      </label>
      <select
        id={id}
        name="appRole"
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={inputClass}
      >
        {appRoles.map((role) => (
          <option key={role} value={role}>
            {appRoleLabel(role)}
          </option>
        ))}
      </select>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

export function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-block rounded-sm px-2 py-0.5 font-mono text-xs uppercase tracking-widest ${
        active ? "bg-sage text-white" : "bg-alabaster text-charcoal"
      }`}
    >
      {active ? "Active" : "Inactive"}
    </span>
  );
}
