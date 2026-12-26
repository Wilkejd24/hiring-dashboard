"use client";

import { useEffect, useState } from "react";
import { SegmentedControl } from "@/components/controls/segmented-control";
import { button, select } from "@/components/controls/styles";
import type { AddForm } from "@/data/access/time-off-adding";
import { daysWords, type Days, type Part } from "@/data/time-off/model";
import { useSave } from "@/components/forms/use-save";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { FieldError } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { addTimeOffAction, correctAddedAction, openAddAction } from "./change-actions";
import { DayPicker } from "./day-picker";
import { PARTS } from "./parts";
import { Problem } from "./problem";
import { firstNameOrAll } from "@/data/core/first-name";

/** What was added for someone, being corrected. */
export type Correcting = Days & { id: string; stamp: string; personId: string; name: string };
type Props = { onClose: () => void; today: string; editing?: Correcting };

/** Stories 24.4 and 24.5: time off put in for somebody who still emails, or the approver's own of days past. */
export function AddSheet({ open, ...props }: Props & { open: boolean }) {
  return (
    <Dialog open={open} onClose={props.onClose} title={props.editing ? `Change ${firstNameOrAll(props.editing.name)}’s days` : "Add time off for someone"} testId="add-time-off">
      <Add {...props} />
    </Dialog>
  );
}

/** Drawn only while the sheet is open, so each opening starts afresh. */
function Add({ onClose, today, editing }: Props) {
  const [personId, setPersonId] = useState(editing?.personId ?? "");
  const [days, setDays] = useState<Days | null>(editing ? { first: editing.first, last: editing.last, part: editing.part } : null);
  const [form, setForm] = useState<AddForm | "failed" | null>(null);
  const { save, pending, error, fixed } = useSave();
  const changed = editing ? !days || days.first !== editing.first || days.last !== editing.last || days.part !== editing.part : days !== null || personId !== "";
  useUnsavedGuard(changed && !pending, editing ? "Discard your changes to these days?" : "Discard this time off?");
  useEffect(() => {
    let here = true;
    openAddAction()
      .catch(() => null)
      .then((r) => here && setForm(r?.ok ? r.data : "failed"));
    return () => void (here = false);
  }, []);
  const known = form && form !== "failed" ? form : null;
  const person = editing?.name ?? known?.people.find((p) => p.id === personId)?.name;
  const words = days ? daysWords(days, today) : "";

  function send() {
    if (!days || !personId) return;
    save(() => (editing ? correctAddedAction(editing.id, editing.stamp, days) : addTimeOffAction(personId, days)), null, (done) => {
      announceSaved(editing ? "Saved" : `Added for ${done.name}`);
      onClose();
    });
  }

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      {editing ? null : (
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Who?</span>
          <select
            className={select}
            value={personId}
            onChange={(e) => {
              setPersonId(e.target.value);
              fixed("personId");
              fixed("days");
            }}
          >
            <option value="">Choose a person</option>
            {known?.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <FieldError id="add-who" message={error?.fields.personId} />
        </label>
      )}
      {form === "failed" ? <p className="m-0 text-sm text-text-muted">Couldn’t load. Close this and try again.</p> : null}
      <DayPicker
        today={today}
        earliest={known?.earliest}
        days={days}
        others={known?.others.filter((o) => o.who !== personId) ?? []}
        onPick={(next) => {
          setDays(next);
          fixed("days");
        }}
      />
      {days && days.first === days.last ? <SegmentedControl block label="How much of the day" segments={PARTS} selected={days.part} onSelect={(part) => (setDays({ ...days, part: part as Part }), fixed("days"))} /> : null}
      <p className="m-0 text-sm text-text-muted">
        {known && personId === known.me ? "For days of yours that have begun. For later ones, use Add my time off." : `This counts as a yes. ${person ? `${firstNameOrAll(person)} sees it too.` : "They see it too."}`}
      </p>
      <FieldError id="add-days" message={error?.fields.days} />
      {error && Object.keys(error.fields).length === 0 ? <Problem error={error} onReload={onClose} /> : null}
      <button type="submit" className={`${button()} w-full whitespace-normal`} disabled={pending || !days || !personId || !changed}>
        {pending ? "Saving…" : !personId ? "Choose who it is for" : !days ? "Choose the days" : editing ? `Change to ${words}` : `Add ${words}`}
      </button>
    </form>
  );
}
