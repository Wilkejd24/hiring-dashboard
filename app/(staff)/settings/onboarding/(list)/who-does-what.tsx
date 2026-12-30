"use client";

// "Who does what" on the Steps page: the three jobs both lists use.

import { useState, useTransition } from "react";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { Dialog } from "@/components/dialogs/dialog";
import { Avatar } from "@/components/display/avatar";
import { announceSaved } from "@/components/display/saved-message";
import { CONNECTION } from "@/components/forms/connection-error";
import { ErrorBox } from "@/components/forms/form-messages";
import type { JobHolder } from "@/data/access/staff-jobs";
import { JOB_TITLES } from "@/data/offboarding/step-kinds";
import { setStaffJobAction } from "./job-actions";

const row = "flex items-center gap-x-4 px-5 py-3 max-[759px]:gap-x-3 max-[759px]:px-4";
const label = "w-24 shrink-0 text-sm font-semibold max-[759px]:w-20";

function ChangeHolder({ holder, staff }: { holder: JobHolder; staff: { id: string; name: string }[] }) {
  const current = holder.active ? (holder.userId ?? "") : "";
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const title = JOB_TITLES[holder.job];

  function save() {
    setError(null);
    startSaving(async () => {
      const result = await setStaffJobAction(holder.job, userId).catch(() => null);
      if (!result?.ok) return setError(result?.error.message ?? CONNECTION);
      setOpen(false);
      announceSaved(`${title} saved`);
    });
  }

  return (
    <>
      <button type="button" className={textButton} aria-label={`Change ${title}`} onClick={() => (setUserId(current), setError(null), setOpen(true))}>
        Change
      </button>
      <Dialog open={open} onClose={() => !saving && setOpen(false)} title={`Who does ${title}?`}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!saving) save();
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="eyebrow">Staff member</span>
            <select className={inputClass} value={userId} disabled={saving} onChange={(e) => setUserId(e.target.value)}>
              <option value="">Nobody</option>
              {staff.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          {error ? <ErrorBox>{error}</ErrorBox> : null}
          <div className="flex justify-end gap-2">
            <button type="button" className={textButton} disabled={saving} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="submit" className={primaryButton} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

export function WhoDoesWhat({ holders, staff }: { holders: JobHolder[]; staff: { id: string; name: string }[] }) {
  return (
    <div className="flex flex-col gap-3" data-testid="who-does-what">
      <div>
        <h3 className="m-0">Who does what</h3>
        <p className="text-sm text-text-muted">Both lists use these. Change a name here and every new list follows.</p>
      </div>
      <ul className="m-0 flex list-none flex-col divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
        <li className={row}>
          <span className={label}>Supervisor</span>
          <span className="min-w-0 flex-1 text-sm text-text-muted">Whoever runs it. You choose each time.</span>
        </li>
        {holders.map((holder) => (
          <li key={holder.job} className={row}>
            <span className={label}>{JOB_TITLES[holder.job]}</span>
            {holder.userId && holder.active ? (
              <span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                <Avatar name={holder.name!} id={holder.userId} size={28} />
                <span className="[overflow-wrap:anywhere]">{holder.name}</span>
              </span>
            ) : (
              <span className="min-w-0 flex-1 text-sm text-text-muted">Nobody yet</span>
            )}
            <ChangeHolder holder={holder} staff={staff} />
          </li>
        ))}
      </ul>
    </div>
  );
}
