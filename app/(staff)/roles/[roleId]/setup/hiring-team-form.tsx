"use client";

import { useActionState } from "react";
import type { RolePage } from "@/data/access/roles";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, secondaryButton } from "@/components/controls/styles";
import { submitKeepingText } from "@/components/forms/submit-keeping-text";
import { useUnsavedGuard, useFormChanged } from "@/components/unsaved-work/leaving";
import { saveRoleTeamAction } from "./team-actions";

const choice = "flex min-h-8 items-center gap-2 text-base max-[759px]:min-h-11";

/** Epic 16 story 2: the hiring lead, the team, and the off-by-default limit on who can see the role. Saved on its own button. */
export function HiringTeamForm({ roleId, team, staff }: { roleId: string; team: RolePage["team"]; staff: RolePage["staff"] }) {
  const [state, action, pending] = useActionState(saveRoleTeamAction, null);
  const { ref: form, changed, onChange } = useFormChanged(state?.ok ? state : null);
  useUnsavedGuard(changed && !pending, "Discard your changes to the hiring team?");
  // Someone already on the team who has since been deactivated stays listed, so saving doesn't drop them.
  const onTeam = [...(team.lead ? [team.lead] : []), ...team.members];
  const people = [...staff, ...onTeam.filter((p) => !p.active).map((p) => ({ userId: p.userId, name: `${p.name} (inactive)` }))];
  const members = new Set(team.members.map((m) => m.userId));
  const error = state && !state.ok ? state.error : null;
  return (
    <form ref={form} onChange={onChange} onSubmit={submitKeepingText(action)} data-testid="hiring-team-form" noValidate>
      <input type="hidden" name="roleId" value={roleId} />
      <h5 className="mb-2 text-base font-semibold">Hiring team</h5>
      <label htmlFor="hiring-lead" className="mb-1 block text-sm font-semibold">
        Hiring lead
      </label>
      <select id="hiring-lead" name="leadId" defaultValue={team.lead?.userId ?? ""} className={inputClass}>
        <option value="">No hiring lead</option>
        {people.map((p) => (
          <option key={p.userId} value={p.userId}>
            {p.name}
          </option>
        ))}
      </select>
      <fieldset className="mt-3">
        <legend className="mb-1 text-sm font-semibold">Team members</legend>
        <div className="max-h-60 overflow-y-auto">
          {people.map((p) => (
            <label key={p.userId} className={choice}>
              <input type="checkbox" name="memberIds" value={p.userId} defaultChecked={members.has(p.userId)} /> {p.name}
            </label>
          ))}
        </div>
      </fieldset>
      <label className={`${choice} mt-3`}>
        <input type="checkbox" name="limited" defaultChecked={team.limited} aria-describedby="limited-help" /> Only the hiring lead, team and admins can see this role
      </label>
      <p id="limited-help" className="text-sm text-text-muted">
        Off: everyone with an account sees it. Anyone invited to interview a candidate can still see that candidate.
      </p>
      <FieldError id="limited-error" message={error?.fields?.limited} />
      {error && !error.fields?.limited ? <ErrorBox>{error.message}</ErrorBox> : null}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" className={secondaryButton} disabled={pending}>
          {pending ? "Saving…" : "Save team"}
        </button>
        {state?.ok && !pending ? (
          <span role="status" className="text-sm text-text-muted">
            Saved.
          </span>
        ) : null}
      </div>
    </form>
  );
}
