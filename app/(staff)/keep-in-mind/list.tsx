"use client";

import Link from "@/components/controls/link";
import { useState, useTransition } from "react";
import { Card } from "@/components/display/card";
import { EmptyState } from "@/components/display/empty-state";
import { link, inputClass, secondaryButton, textButton } from "@/components/controls/styles";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { removeFromKeepInMindAction } from "./actions";
import { AddToRoleDialog } from "@/components/keep-in-mind/add-to-role-dialog";
import { KeepDialog } from "@/components/keep-in-mind/keep-dialog";
import { CONNECTION } from "@/components/forms/connection-error";

/** Story 16.8: the one keep-in-mind list, searched in the browser (no names in the address). */

export type KeptRow = {
  personId: string;
  name: string;
  note: string | null;
  added: string;
  /** When the person's record will be deleted, in words. */
  fate: string;
  applications: { applicationId: string; roleId: string; roleTitle: string; status: string }[];
};

export function KeptList({ rows }: { rows: KeptRow[] }) {
  const [query, setQuery] = useState("");
  const [add, setAdd] = useState<KeptRow | null>(null);
  const [edit, setEdit] = useState<KeptRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, startRemoving] = useTransition();
  const q = query.trim().toLowerCase();
  const shown = q ? rows.filter((r) => [r.name, r.note ?? "", ...r.applications.map((a) => a.roleTitle)].some((t) => t.toLowerCase().includes(q))) : rows;

  function remove(row: KeptRow) {
    setError(null);
    startRemoving(async () => {
      try {
        const result = await removeFromKeepInMindAction(row.personId);
        if (result.ok) announceSaved("Removed from Keep in mind");
        else setError(result.error.message);
      } catch {
        setError(CONNECTION);
      }
    });
  }

  if (rows.length === 0) {
    return (
      <Card bodyClassName="p-0">
        <EmptyState title="Nobody here yet" hint="Choose Keep in mind from the ⋯ menu on a candidate's profile." />
      </Card>
    );
  }
  return (
    <>
      <input type="search" className={`${inputClass} max-w-md`} placeholder="Search name, note or role" aria-label="Search the list" value={query} onChange={(e) => setQuery(e.target.value)} />
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      <Card bodyClassName="p-0">
        {shown.length === 0 ? (
          <EmptyState title="Nobody matches" hint="Try part of a name or a role." />
        ) : (
          <ul className="m-0 list-none divide-y divide-divider p-0">
            {shown.map((r) => (
              <li key={r.personId} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3 max-[759px]:px-4" data-testid="kept-row">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="m-0 break-words font-semibold">
                    {r.applications[0] ? (
                      <Link href={`/roles/${r.applications[0].roleId}/applications/${r.applications[0].applicationId}`} className={link}>
                        {r.name}
                      </Link>
                    ) : (
                      r.name
                    )}
                  </p>
                  {r.note ? <p className="m-0 mt-0.5 whitespace-pre-wrap break-words text-sm">{r.note}</p> : null}
                  <p className="m-0 mt-0.5 text-sm text-text-muted">{r.applications.map((a) => `${a.roleTitle} (${a.status})`).join(" · ")}</p>
                  <p className="m-0 mt-0.5 text-sm text-text-muted">
                    Added {r.added} · <span data-testid="kept-fate">{r.fate}</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {r.applications[0] ? (
                    <button type="button" className={secondaryButton} data-opens onClick={() => setAdd(r)}>
                      Add to a role
                    </button>
                  ) : null}
                  {r.applications[0] ? (
                    <button type="button" className={`${textButton} min-h-11`} data-opens onClick={() => setEdit(r)}>
                      Note
                    </button>
                  ) : null}
                  <button type="button" className={`${textButton} min-h-11`} disabled={removing} onClick={() => remove(r)}>
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {add?.applications[0] ? <AddToRoleDialog open onClose={() => setAdd(null)} applicationId={add.applications[0].applicationId} name={add.name} /> : null}
      {edit?.applications[0] ? (
        <KeepDialog open onClose={() => setEdit(null)} applicationId={edit.applications[0].applicationId} personId={edit.personId} name={edit.name} kept={{ note: edit.note }} />
      ) : null}
    </>
  );
}
