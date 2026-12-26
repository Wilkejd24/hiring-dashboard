"use client";

import { useEffect, useState } from "react";
import { SegmentedControl } from "@/app/ui/segmented-control";
import { button, textarea } from "@/app/ui/styles";
import type { AskForm, MyTimeOff } from "@/src/access/time-off-views";
import { daysWords, listWords, meets, NOTE_MAX, type Days, type Part } from "@/src/time-off/model";
import { useSave } from "../communications/use-save";
import { announceSaved, Dialog, FieldError, useUnsavedGuard } from "../roles/ui";
import { askForTimeOffAction, changeAskedAction, openAskAction, takeBackAskedAction } from "./actions";
import { DayPicker } from "./day-picker";
import { Problem } from "./problem";
import { announceWithUndo } from "./undo";

const PARTS = [
  { key: "all", label: "All day" },
  { key: "morning", label: "Morning" },
  { key: "afternoon", label: "Afternoon" },
];

/** Story 24.1: asking for days, or changing a request that still waits. */
export function AskSheet({ open, onClose, onSent, today, editing }: { open: boolean; onClose: () => void; onSent?: () => void; today: string; editing?: MyTimeOff }) {
  return (
    <Dialog open={open} onClose={onClose} title={editing ? "Change your request" : "Ask for time off"} testId="ask-time-off">
      <Ask onClose={onClose} onSent={onSent} today={today} editing={editing} />
    </Dialog>
  );
}

/** Drawn only while the sheet is open, so each opening starts afresh. */
function Ask({ onClose, onSent, today, editing }: { onClose: () => void; onSent?: () => void; today: string; editing?: MyTimeOff }) {
  const [days, setDays] = useState<Days | null>(editing ? { first: editing.first, last: editing.last, part: editing.part } : null);
  const [note, setNote] = useState(editing?.note ?? "");
  const [form, setForm] = useState<AskForm | "failed" | null>(null);
  const { save, pending, error, fixed } = useSave();
  const changed = editing ? note !== editing.note || !days || days.first !== editing.first || days.last !== editing.last || days.part !== editing.part : days !== null || note.trim() !== "";
  useUnsavedGuard(changed && !pending, editing ? "Discard your changes to this request?" : "Discard this request?");
  useEffect(() => {
    let here = true;
    openAskAction()
      .catch(() => null)
      .then((r) => here && setForm(r?.ok ? r.data : "failed"));
    return () => void (here = false);
  }, []);
  const others = form && form !== "failed" ? form.others : [];
  const also = days ? others.filter((o) => meets(days, o)) : [];
  const words = days ? daysWords(days, today) : "";

  function send() {
    if (!days) return;
    const input = { ...days, note };
    if (editing) {
      return save(() => changeAskedAction(editing.id, editing.stamp, input), null, () => {
        announceSaved("Saved");
        onClose();
      });
    }
    save(() => askForTimeOffAction(input), null, (sent) => {
      announceWithUndo(sent.to ? `Sent to ${sent.to}` : "Sent", () => takeBackAskedAction(sent.id, sent.stamp), "Taken back");
      onClose();
      onSent?.();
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
      <DayPicker
        today={today}
        days={days}
        others={others}
        onPick={(next) => {
          setDays(next);
          fixed("days");
        }}
      />
      {days && days.first === days.last ? <SegmentedControl block label="How much of the day" segments={PARTS} selected={days.part} onSelect={(part) => (setDays({ ...days, part: part as Part }), fixed("days"))} /> : null}
      <div aria-live="polite">
        {also.length > 0 ? (
          <p className="m-0 text-sm text-text-muted" data-testid="also-off">
            Also off then: {listWords(also.map((o) => `${o.name} (${daysWords(o, today)})`))}. You can still ask.
          </p>
        ) : form === "failed" ? (
          <p className="m-0 text-sm text-text-muted">Couldn’t load who else is off. You can still ask.</p>
        ) : null}
      </div>
      <FieldError id="ask-days" message={error?.fields.days} />
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">
          Note <span className="font-normal text-text-muted">if you like. {form && form !== "failed" ? form.readers : "Only whoever answers sees it."}</span>
        </span>
        <textarea
          className={textarea}
          rows={2}
          value={note}
          maxLength={NOTE_MAX}
          onChange={(e) => {
            setNote(e.target.value);
            fixed("note");
          }}
        />
        <FieldError id="ask-note" message={error?.fields.note} />
      </label>
      {error && Object.keys(error.fields).length === 0 ? <Problem error={error} onReload={onClose} /> : null}
      <div className="flex flex-col gap-2">
        <button type="submit" className={`${button()} w-full whitespace-normal`} disabled={pending || !days || (editing && !changed)}>
          {pending ? "Sending…" : !days ? "Choose your days" : editing ? `Change to ${words}` : `Ask for ${words}`}
        </button>
      </div>
    </form>
  );
}
