"use client";

import { useEffect, useState } from "react";
import { SegmentedControl } from "@/components/controls/segmented-control";
import { button, textarea } from "@/components/controls/styles";
import type { AskForm, MyTimeOff } from "@/data/access/time-off-views";
import { daysWords, listWords, meets, NOTE_MAX, type Days, type Part } from "@/data/time-off/model";
import { useSave } from "@/components/forms/use-save";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { FieldError } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { askForTimeOffAction, changeAskedAction, openAskAction, takeBackAskedAction } from "./actions";
import { changeYesAction } from "./change-actions";
import { DayPicker } from "./day-picker";
import { PARTS } from "./parts";
import { Problem } from "./problem";
import { announceWithUndo } from "./undo";

type Props = { onClose: () => void; onSent?: () => void; today: string; /** The approver: what they put in is a yes. */ own?: boolean; /** A request that still waits, or time off with a yes, whose days are being changed. */ editing?: MyTimeOff };

/** Stories 24.1, 24.4 and 24.5: asking for days, or changing them. The approver only adds them. */
export function AskSheet({ open, ...props }: Props & { open: boolean }) {
  const { editing } = props;
  return (
    <Dialog open={open} onClose={props.onClose} title={!editing ? (props.own ? "Add my time off" : "Ask for time off") : editing.state === "yes" ? "Change the days" : "Change your request"} testId="ask-time-off">
      <Ask {...props} />
    </Dialog>
  );
}

/** Drawn only while the sheet is open, so each opening starts afresh. */
function Ask({ onClose, onSent, today, own: isOwn, editing }: Props) {
  // New days for a yes are a new request: the old days stand until it has its own yes.
  const replacing = editing?.state === "yes";
  const now = replacing ? editing : editing?.instead;
  const [days, setDays] = useState<Days | null>(editing ? { first: editing.first, last: editing.last, part: editing.part } : null);
  // A note written about the old days is not carried to new ones.
  const [note, setNote] = useState(editing && editing.state !== "yes" ? editing.note : "");
  const [form, setForm] = useState<AskForm | "failed" | null>(null);
  const { save, pending, error, fixed } = useSave();
  const changed = editing ? note !== (replacing ? "" : editing.note) || !days || days.first !== editing.first || days.last !== editing.last || days.part !== editing.part : days !== null || note.trim() !== "";
  useUnsavedGuard(changed && !pending, editing ? "Discard your changes to this request?" : "Discard this request?");
  useEffect(() => {
    let here = true;
    openAskAction()
      .catch(() => null)
      .then((r) => here && setForm(r?.ok ? r.data : "failed"));
    return () => void (here = false);
  }, []);
  const own = isOwn || (form !== null && form !== "failed" && form.own);
  const others = form && form !== "failed" ? form.others : [];
  const also = days ? others.filter((o) => meets(days, o)) : [];
  const words = days ? daysWords(days, today) : "";
  const to = form && form !== "failed" ? form.to : null;

  function send() {
    if (!days) return;
    const input = { ...days, note };
    if (replacing) {
      return save(() => changeYesAction(editing.id, editing.stamp, input), null, (sent) => {
        announceSaved(sent.agreed ? "Saved" : sent.to ? `Sent to ${sent.to}` : "Sent");
        onClose();
      });
    }
    if (editing) {
      return save(() => changeAskedAction(editing.id, editing.stamp, input), null, () => {
        announceSaved("Saved");
        onClose();
      });
    }
    save(() => askForTimeOffAction(input), null, (sent) => {
      if (sent.agreed) announceSaved("Added");
      else announceWithUndo(sent.to ? `Sent to ${sent.to}` : "Sent", () => takeBackAskedAction(sent.id, sent.stamp), "Taken back");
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
      {now ? <p className="m-0 text-sm text-text-muted">Now: {daysWords(now, today)}</p> : null}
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
            Also off then: {listWords(also.map((o) => `${o.name} (${daysWords(o, today)})`))}. You can still {own ? "add your days" : "ask"}.
          </p>
        ) : form === "failed" ? (
          <p className="m-0 text-sm text-text-muted">Couldn’t load who else is off. You can still {own ? "add your days" : "ask"}.</p>
        ) : null}
      </div>
      {replacing && !own ? <p className="m-0 text-sm text-text-muted">Your old days stay until {to ?? "whoever answers"} says yes to the new ones.</p> : null}
      <FieldError id="ask-days" message={error?.fields.days} />
      {own ? null : <label className="flex flex-col gap-1.5">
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
      </label>}
      {error && Object.keys(error.fields).length === 0 ? <Problem error={error} onReload={onClose} /> : null}
      <div className="flex flex-col gap-2">
        <button type="submit" className={`${button()} w-full whitespace-normal`} disabled={pending || !days || (editing && !changed) || (replacing && days.first === editing.first && days.last === editing.last && days.part === editing.part)}>
          {pending ? (own ? "Saving…" : "Sending…") : !days ? "Choose your days" : editing && (own || !replacing) ? `Change to ${words}` : `${own ? "Add" : "Ask for"} ${words}`}
        </button>
      </div>
    </form>
  );
}
