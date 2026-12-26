"use client";

import { useState } from "react";
import { Callout } from "@/app/ui/callout";
import { Card } from "@/app/ui/card";
import { button, select } from "@/app/ui/styles";
import type { TimeOffSetup } from "@/src/access/time-off-setup";
import { firstName, listWords } from "@/src/time-off/model";
import { useSave } from "../../communications/use-save";
import { ErrorBox, FieldError, useUnsavedGuard } from "../../roles/ui";
import { saveTimeOffSetupAction } from "./actions";

/** Story 24.1: who answers requests, and who does while they are off. */
export function SetupForm({ setup }: { setup: TimeOffSetup }) {
  // Someone who can no longer sign in is not in the list: the box is empty until another is chosen.
  const saved = { approverId: setup.approver?.active ? setup.approver.id : "", backupId: setup.backup?.active ? setup.backup.id : "" };
  const [value, setValue] = useState(saved);
  const { save, pending, error, fixed } = useSave();
  const changed = value.approverId !== saved.approverId || value.backupId !== saved.backupId;
  useUnsavedGuard(changed && !pending, "Discard your changes to time off?");
  const left = [setup.approver, setup.backup].filter((p) => p && !p.active).map((p) => p!.name);
  const stillThere = [setup.approver, setup.backup].find((p) => p?.active);
  const box = (key: "approverId" | "backupId", label: string, line: string) => (
    <div>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">{label}</span>
        <select
          className={select}
          value={value[key]}
          aria-invalid={error?.fields[key] ? true : undefined}
          aria-describedby={`${key}-line${error?.fields[key] ? ` ${key}-error` : ""}`}
          onChange={(e) => {
            setValue({ ...value, [key]: e.target.value });
            fixed(key);
          }}
        >
          <option value="">Choose someone</option>
          {setup.people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <p id={`${key}-line`} className="m-0 mt-1.5 text-sm text-text-muted">
        {line}
      </p>
      <FieldError id={`${key}-error`} message={error?.fields[key]} />
    </div>
  );
  return (
    <>
      {left.length > 0 ? (
        <Callout tone="warning" title={`${listWords(left)} can no longer sign in`}>
          {stillThere ? `Requests go to ${firstName(stillThere.name)} for now, except ${firstName(stillThere.name)}’s own.` : "Requests wait until you choose someone. None is lost."}
        </Callout>
      ) : null}
      <Card>
        <form
          className="flex max-w-[440px] flex-col gap-5"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save(() => saveTimeOffSetupAction(value), "Saved");
          }}
        >
          {box("approverId", "Who approves time off", "Says yes or no to everyone, and can read their notes.")}
          {box("backupId", "Backup", "Answers the approver’s own requests, and everyone’s while the approver is off.")}
          {error && Object.keys(error.fields).length === 0 ? <ErrorBox>{error.message}</ErrorBox> : null}
          <button type="submit" className={`${button()} self-start`} disabled={pending || (!changed && left.length === 0 && setup.approver !== null)}>
            {pending ? "Saving…" : "Save"}
          </button>
          <p className="m-0 text-sm text-text-muted">{setup.approver ? "Requests that are waiting move to whoever you choose." : "Staff see nothing about time off until you save this."}</p>
        </form>
      </Card>
    </>
  );
}
