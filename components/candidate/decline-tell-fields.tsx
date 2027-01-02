"use client";

// What the Decline dialog asks about telling the candidate.

import { inputClass } from "@/components/controls/styles";
import { LaterOrNothing, NOTHING_SENT } from "./later-or-nothing";
import type { Candidate } from "./move-wording";
import type { TellInfo } from "./reason-dialog";
import type { DeclineMessage } from "./use-decline-message";

export function DeclineTellFields({ declining, tell, message, candidate, pending }: { declining: boolean; tell: TellInfo | undefined; message: DeclineMessage; candidate: Candidate; pending: boolean }) {
  const { mayTell, choice, setChoice, initialChoice, subject, setSubject, body, setBody, drafting } = message;
  // Known from the dialog's `tell`, or from the screen that offered the move.
  const noEmail = tell ? tell.email === null : Boolean(candidate.noEmail);
  return (
    <>
      {declining && noEmail ? (
        <div className="mt-3">
          <p className="text-sm text-text-muted" data-testid="decline-no-email">
            No email address — log a contact when you tell them.
          </p>
          <label className="mt-1 flex items-center gap-1.5 text-base max-[759px]:min-h-11">
            <input type="checkbox" checked={choice === "none"} disabled={pending} onChange={(e) => setChoice(e.target.checked ? "none" : initialChoice)} />
            Don’t remind me to tell them
          </label>
        </div>
      ) : null}
      {declining && !noEmail && !tell ? <LaterOrNothing legend={`Tell ${candidate.firstName}`} nothing={choice === "none"} onChange={(n) => setChoice(n ? "none" : "batch")} disabled={pending} /> : null}
      {mayTell && tell ? (
        <fieldset className="mt-3" data-testid="decline-tell">
          <legend className="eyebrow">Tell {candidate.firstName}</legend>
          <div className="mt-1 flex flex-col gap-1 text-base">
            <label className="flex items-center gap-1.5">
              <input type="radio" name="decline-tell" checked={choice === "now"} disabled={pending} onChange={() => setChoice("now")} />
              Send the decision message now
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" name="decline-tell" checked={choice === "batch"} disabled={pending} onChange={() => setChoice("batch")} />
              Send it later, with the decision batch
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" name="decline-tell" checked={choice === "none"} disabled={pending} onChange={() => setChoice("none")} />
              Don’t send anything
            </label>
          </div>
          {choice === "now" ? (
            <div className="mt-2 flex flex-col gap-2">
              <p className="text-sm">
                <span className="eyebrow">To</span> {tell.email}
              </p>
              <div>
                <label htmlFor="decline-subject" className="eyebrow block">
                  Subject
                </label>
                <input id="decline-subject" className={inputClass} value={subject} maxLength={200} disabled={pending || drafting} onChange={(e) => setSubject(e.target.value)} />
              </div>
              <div>
                <label htmlFor="decline-body" className="eyebrow block">
                  Message
                </label>
                <textarea id="decline-body" rows={6} className={inputClass} value={body} disabled={pending || drafting} onChange={(e) => setBody(e.target.value)} />
              </div>
              {!drafting && (subject.trim() === "" || body.trim() === "") ? (
                <p className="text-sm text-text-muted" data-testid="decline-write-hint">
                  Write the subject and message, or choose the decision batch.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="mt-1 text-sm text-text-muted">
              {choice === "none" ? NOTHING_SENT : `Nothing is sent now. ${candidate.firstName} stays in the Not told list until the batch is sent.`}
            </p>
          )}
        </fieldset>
      ) : null}
    </>
  );
}
