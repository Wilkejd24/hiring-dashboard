"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/display/avatar";
import { button, textarea } from "@/components/controls/styles";
import type { ToAnswer } from "@/data/access/time-off-views";
import { daysWords, REASON_MAX } from "@/data/time-off/model";
import { useSave } from "@/components/forms/use-save";
import { announceSaved } from "@/components/display/saved-message";
import { FieldError } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { answerTimeOffAction, undoYesAction } from "./actions";
import { Problem } from "./problem";
import { announceWithUndo } from "./undo";
import { firstNameOrAll } from "@/data/core/first-name";

/** Story 24.2: a request in "Needs you today", answered where it stands. */
export function RequestRow({ r, today, children }: { r: ToAnswer; today: string; /** Who else is off then, drawn on the server so Home does not carry its code. */ children: React.ReactNode }) {
  const { save, pending, error, fixed, clear } = useSave();
  const [saying, setSaying] = useState(false);
  const [reason, setReason] = useState("");
  const noButton = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const first = firstNameOrAll(r.name);
  useUnsavedGuard(saying && reason.trim() !== "" && !pending, `Discard what you wrote to ${first}?`);
  useEffect(() => {
    if (saying) box.current?.focus();
  }, [saying]);
  const why = error?.fields.reason;

  const yes = () =>
    save(() => answerTimeOffAction(r.id, r.stamp, { yes: true }), null, (done) =>
      announceWithUndo(`${done.name} has your yes`, () => undoYesAction(done.id, done.stamp), "Undone. The request is waiting again."),
    );
  const no = () => save(() => answerTimeOffAction(r.id, r.stamp, { yes: false, reason }), null, (done) => announceSaved(`Sent to ${done.name}`, undefined, true));

  return (
    <li className="flex gap-3 px-5 py-4 max-[759px]:px-4" data-testid="time-off-request">
      <Avatar name={r.name} id={r.personId} />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div>
          <p className="m-0 font-semibold break-words">
            {r.name} asks for {daysWords(r, today)}
          </p>
          {r.instead ? <p className="m-0 text-sm text-text-muted">Instead of {daysWords(r.instead, today)}</p> : null}
          {r.note ? <p className="m-0 text-sm break-words whitespace-pre-line text-text-muted">“{r.note}”</p> : null}
        </div>
        {children}
        {saying ? (
          <form
            className="flex flex-col gap-3"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              no();
            }}
          >
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold">Why not? {first} will read this.</span>
              <textarea
                ref={box}
                className={textarea}
                rows={2}
                value={reason}
                maxLength={REASON_MAX}
                aria-invalid={why ? true : undefined}
                aria-describedby={why ? `why-${r.id}` : undefined}
                onChange={(e) => {
                  setReason(e.target.value);
                  fixed("reason");
                }}
              />
              <FieldError id={`why-${r.id}`} message={why} />
            </label>
            {error && !why ? <Problem error={error} onReload={clear} /> : null}
            <div className="flex gap-2">
              <button type="submit" className={`${button()} max-[759px]:flex-1`} disabled={pending}>
                {pending ? "Sending…" : "Send the no"}
              </button>
              <button
                type="button"
                className={button({ variant: "ghost" })}
                disabled={pending}
                onClick={() => {
                  setSaying(false);
                  requestAnimationFrame(() => noButton.current?.focus());
                }}
              >
                Back
              </button>
            </div>
          </form>
        ) : (
          <>
            {error ? <Problem error={error} onReload={clear} /> : null}
            <div className="flex gap-2">
              <button type="button" className={`${button()} max-[759px]:flex-1 min-[760px]:min-w-28`} disabled={pending} onClick={yes}>
                Yes<span className="sr-only"> to {r.name}</span>
              </button>
              <button ref={noButton} type="button" className={`${button({ variant: "secondary" })} max-[759px]:flex-1 min-[760px]:min-w-28`} disabled={pending} onClick={() => setSaying(true)}>
                No<span className="sr-only"> to {r.name}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </li>
  );
}
