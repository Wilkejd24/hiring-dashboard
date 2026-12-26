"use client";

import { useEffect, useState } from "react";
import { button, textarea } from "@/components/controls/styles";
import type { ActionResult } from "@/data/core/result";
import { REQUEST_NOTE_MAX } from "@/data/communications/model";
import { ErrorBox } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { useSave } from "@/components/forms/use-save";
import { markAnswersSeenAction, settleChangeAction, writeBackAction } from "./actions";

/** The asker has opened their answer. */
export function Seen({ id, stamp }: { id: string; stamp: string }) {
  useEffect(() => {
    void markAnswersSeenAction([{ id, stamp }]).catch(() => {});
  }, [id, stamp]);
  return null;
}

function Write({ label, action, done, call, cancel }: { label: string; action: string; done: string; call: (body: string) => Promise<ActionResult<{ id: string }>>; cancel?: () => void }) {
  const [body, setBody] = useState("");
  const { save, pending, error } = useSave();
  useUnsavedGuard(body.trim() !== "" && !pending, "Discard your unsaved message?");
  return (
    <form
      noValidate
      className="flex flex-col gap-2 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card"
      onSubmit={(e) => {
        e.preventDefault();
        save(() => call(body), done, () => {
          setBody("");
          cancel?.();
        });
      }}
    >
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {label}
        <textarea className={textarea} rows={3} value={body} maxLength={REQUEST_NOTE_MAX} onChange={(e) => setBody(e.target.value)} aria-invalid={error?.fields.note ? true : undefined} />
      </label>
      {error?.fields.note ? (
        <span role="alert" className="text-[13px] font-semibold text-danger-text">
          {error.fields.note}
        </span>
      ) : null}
      {error && !error.fields.note ? <ErrorBox>{error.message}</ErrorBox> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={button()}>
          {pending ? "Saving…" : action}
        </button>
        {cancel ? (
          <button type="button" disabled={pending} className={button({ variant: "ghost" })} onClick={cancel}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}

export function AnswerBack({ id, stamp }: { id: string; stamp: string }) {
  return <Write label="Your answer" action="Send it" done="Sent" call={(body) => writeBackAction(id, stamp, body)} />;
}

export function SomethingChanged({ id, stamp }: { id: string; stamp: string }) {
  const [open, setOpen] = useState(false);
  if (open) return <Write label="What changed? A new date, or it’s called off." action="Tell communications" done="Sent" call={(body) => writeBackAction(id, stamp, body)} cancel={() => setOpen(false)} />;
  return (
    <button type="button" className={`${button({ variant: "secondary" })} min-h-12 text-base`} onClick={() => setOpen(true)}>
      The date changed, or it’s off
    </button>
  );
}

export function Settle({ id, stamp, asker }: { id: string; stamp: string; asker: string }) {
  return <Write label={`A line to ${asker} (optional)`} action="It’s taken care of" done="Saved" call={(body) => settleChangeAction(id, stamp, body)} />;
}
