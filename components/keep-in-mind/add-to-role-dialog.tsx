"use client";

import Link from "@/components/controls/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { OtherRoleOptions } from "@/data/access/other-role";
import { link, inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";
import { addToOtherRoleAction, otherRoleOptionsAction } from "@/app/(staff)/keep-in-mind/actions";

/**
 * Story 16.8: "Add to another role". A new application for the same person in
 * an Open or On hold role; the one it starts from stays as it is unless the box
 * to end it is ticked.
 */

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";

export type AddToRoleProps = {
  applicationId: string;
  name: string;
};

export function AddToRoleDialog({ open, onClose, ...rest }: AddToRoleProps & { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={`Add ${rest.name} to another role`} testId="add-to-role-dialog">
      <AddToRoleForm {...rest} onClose={onClose} />
    </Dialog>
  );
}

function AddToRoleForm({ applicationId, onClose }: AddToRoleProps & { onClose: () => void }) {
  const router = useRouter();
  const [options, setOptions] = useState<OtherRoleOptions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [roleId, setRoleId] = useState("");
  const [reason, setReason] = useState("");
  const [bring, setBring] = useState({ files: true, answers: true, notes: false });
  const [endOriginal, setEndOriginal] = useState(false);
  const [saving, startSaving] = useTransition();
  useUnsavedGuard(useChanged({ roleId, reason: reason.trim(), bring, endOriginal }) && !saving, "Discard your unsaved choices?");

  useEffect(() => {
    let current = true;
    otherRoleOptionsAction(applicationId).then(
      (r) => {
        if (!current) return;
        if (r.ok) setOptions(r.data);
        else setError(r.error.message);
      },
      () => current && setError(CONNECTION),
    );
    return () => {
      current = false;
    };
  }, [applicationId]);

  const cancel = (
    <button type="button" className={`${textButton} min-h-11`} onClick={onClose}>
      Cancel
    </button>
  );
  if (!options) {
    return (
      <>
        {error ? <ErrorBox>{error}</ErrorBox> : <p className="text-sm text-text-muted">Loading roles…</p>}
        <div className="mt-4 flex justify-end">{cancel}</div>
      </>
    );
  }

  const open = options.roles.filter((r) => !r.applicationId);
  const already = options.roles.filter((r) => r.applicationId);
  const things = [
    { key: "files" as const, label: "Résumé and files", count: options.files, unit: "file" },
    { key: "answers" as const, label: "Application answers, phone and address", count: null, unit: "" },
    { key: "notes" as const, label: "Notes", count: options.notes, unit: "note" },
  ];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setErrors({});
    startSaving(async () => {
      try {
        const result = await addToOtherRoleAction(applicationId, {
          roleId,
          reason,
          files: bring.files && options!.files > 0,
          answers: bring.answers,
          notes: bring.notes && options!.notes > 0,
          endOriginal: options!.canEnd && endOriginal,
        });
        if (!result.ok) {
          setError(result.error.message);
          setErrors((result.error.details as Record<string, string> | undefined) ?? {});
          return;
        }
        onClose();
        announceSaved("Added to the role");
        router.push(`/roles/${result.data.roleId}/applications/${result.data.applicationId}`);
      } catch {
        setError(CONNECTION);
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Role
        <select className={inputClass} value={roleId} onChange={(e) => setRoleId(e.target.value)} required aria-describedby="add-role-error">
          <option value="" disabled>
            {open.length > 0 ? "Choose a role" : "No other role to add them to"}
          </option>
          {open.map((r) => (
            <option key={r.id} value={r.id}>
              {r.title}
            </option>
          ))}
        </select>
      </label>
      <FieldError id="add-role-error" message={errors.roleId} />
      {already.length > 0 ? (
        <p className="m-0 text-sm text-text-muted" data-testid="add-to-role-already">
          Already in:{" "}
          {already.map((r, i) => (
            <span key={r.id}>
              {i > 0 ? ", " : ""}
              <Link href={`/roles/${r.id}/applications/${r.applicationId}`} className={link} onClick={onClose}>
                {r.title}
              </Link>
            </span>
          ))}
        </p>
      ) : null}

      <label className="flex flex-col gap-1 text-sm font-semibold">
        Why
        <textarea className={inputClass} rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} required aria-describedby="add-reason-error" />
      </label>
      <FieldError id="add-reason-error" message={errors.reason} />

      <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
        <legend className="mb-1 text-sm font-semibold">Bring along</legend>
        {things.map((t) =>
          t.count === 0 ? null : (
            <label key={t.key} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={bring[t.key]} onChange={(e) => setBring({ ...bring, [t.key]: e.target.checked })} />
              {t.label}
              {t.count === null ? "" : ` (${t.count} ${t.unit}${t.count === 1 ? "" : "s"})`}
            </label>
          ),
        )}
        <p className="m-0 text-sm text-text-muted">Ratings, votes and committee feedback stay with this application.</p>
      </fieldset>

      {options.canEnd ? (
        <label className="flex min-h-11 items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={endOriginal} onChange={(e) => setEndOriginal(e.target.checked)} />
          <span>
            Also end this application
            <span className="block text-text-muted">Recorded as Withdrew with your reason. No message is sent.</span>
          </span>
        </label>
      ) : null}

      {error ? <ErrorBox>{error}</ErrorBox> : null}
      <div className="flex justify-end gap-2">
        {cancel}
        <button type="submit" className={`${primaryButton} min-h-11`} disabled={saving || open.length === 0}>
          {saving ? "Adding…" : "Add to role"}
        </button>
      </div>
    </form>
  );
}
