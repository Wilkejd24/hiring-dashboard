import { APP_ROLE_SUMMARIES, appRoleLabel, appRoles, type AppRole } from "@/src/identity/permissions";
import { input } from "@/app/ui/styles";
import { Chip } from "@/app/ui/chip";

export const inputClass = input;

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="border-l-4 border-border-strong pl-2 text-sm font-semibold text-text">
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
        aria-describedby={error ? `${id}-error ${id}-help` : `${id}-help`}
        className={inputClass}
      >
        {appRoles.map((role) => (
          <option key={role} value={role}>
            {appRoleLabel(role)}
          </option>
        ))}
      </select>
      <FieldError id={`${id}-error`} message={error} />
      <ul id={`${id}-help`} className="text-sm text-text-muted" data-testid="role-summaries">
        {appRoles.map((role) => (
          <li key={role}>
            <span className="font-semibold">{appRoleLabel(role)}:</span> {APP_ROLE_SUMMARIES[role]}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function StatusBadge({ active }: { active: boolean }) {
  return (
<Chip variant={active ? "success" : "neutral"}>{active ? "Active" : "Inactive"}</Chip>
  );
}
