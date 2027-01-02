"use client";

// What the Decline dialog asks about telling the candidate.

import { inputClass } from "@/components/controls/styles";
import type { Candidate } from "./move-wording";
import type { TellInfo } from "./reason-dialog";
import type { DeclineMessage } from "./use-decline-message";

export function DeclineTellFields({ declining, tell, message, candidate, pending }: { declining: boolean; tell: TellInfo | undefined; message: DeclineMessage; candidate: Candidate; pending: boolean }) {
  const { mayTell, choice, setChoice, subject, setSubject, body, setBody, drafting } = message;
  return (
    <>
      {declining && tell && tell.canSend && tell.email === null ? (
        <p className="mt-3 text-sm text-text-muted" data-testid="decline-no-email">
          No email address — log a contact when you tell them.
        </p>
      ) : null}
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
              Add to the decision batch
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
            <p className="mt-1 text-sm text-text-muted">Nothing is sent now. {candidate.firstName} stays in the Not told list until the batch is sent.</p>
          )}
        </fieldset>
      ) : null}
    </>
  );
}
