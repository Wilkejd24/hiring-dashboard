"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/app/ui/avatar";
import { Check, TriangleAlert } from "@/app/ui/icons";
import { button, textarea } from "@/app/ui/styles";
import type { ToAnswer } from "@/src/access/time-off-views";
import { daysWords, firstName, listWords, overlapWords, REASON_MAX, weeksToShow } from "@/src/time-off/model";
import { useSave } from "../communications/use-save";
import { announceSaved, FieldError, useUnsavedGuard } from "../roles/ui";
import { answerTimeOffAction, undoYesAction } from "./actions";
import { Problem } from "./problem";
import { announceWithUndo } from "./undo";
import { WeekStrip } from "./week-strip";

const WEEKS = 4;

/** Story 24.2: a request in "Needs you today", answered where it stands. */
export function RequestRow({ r, today }: { r: ToAnswer; today: string }) {
  const { save, pending, error, fixed, clear } = useSave();
  const [saying, setSaying] = useState(false);
  const [reason, setReason] = useState("");
  const noButton = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const first = firstName(r.name);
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
          {r.note ? <p className="m-0 text-sm break-words whitespace-pre-line text-text-muted">“{r.note}”</p> : null}
        </div>
        {r.old ? null : <Others r={r} today={today} />}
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

function Others({ r, today }: { r: ToAnswer; today: string }) {
  const off = overlapWords(r, r.others);
  const asked = [...new Set(r.others.filter((o) => o.asked).map((o) => firstName(o.name)))];
  const weeks = weeksToShow(r, r.others);
  const own = { ...r, who: r.personId, asked: true };
  return (
    <div className="flex max-w-[600px] flex-col gap-2">
      {off ? (
        <p className="m-0 flex items-center gap-1.5 text-sm font-semibold text-warning-text">
          <TriangleAlert size={16} className="shrink-0" />
          {off}
        </p>
      ) : (
        <p className="m-0 flex items-center gap-1.5 text-sm font-semibold text-success-text">
          <Check size={16} className="shrink-0" />
          Nobody else is off
        </p>
      )}
      {asked.length > 0 ? <p className="m-0 text-sm text-text-muted">{listWords(asked)} asked for some of these days too.</p> : null}
      {weeks.slice(0, WEEKS).map((monday) => (
        <WeekStrip key={monday} monday={monday} off={[own, ...r.others]} today={today} />
      ))}
      {weeks.length > WEEKS ? <p className="m-0 text-sm text-text-muted">And {weeks.length - WEEKS} more weeks.</p> : null}
    </div>
  );
}
