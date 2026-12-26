"use client";

// One logged contact in the activity list, with its Correct button.

import { useState } from "react";
import type { ContactItem } from "@/data/access/messages";
import { contactWayLabel } from "@/data/comms/model";
import { formatChurchDate } from "@/components/formatting/format";
import { CorrectContactDialog } from "./correct-contact-dialog";
import { BASE } from "./message-chip-class";

/** E05-REQ-29, 30: one logged contact: its way, date, who logged it, the note, and "Decision" when it told the decision. */
export function ContactRow({ contact: c, canCorrect }: { contact: ContactItem; canCorrect: boolean }) {
  const [correcting, setCorrecting] = useState(false);
  return (
    <li className="border-t border-divider py-3 first:border-t-0" data-testid="logged-contact">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${BASE} border-divider bg-porcelain text-espresso`}>Logged contact</span>
        <b className="text-base" data-testid="contact-way">
          {contactWayLabel(c.way)}
        </b>
        {c.isDecision ? (
          <span className={`${BASE} border-espresso text-espresso`} data-testid="contact-decision">
            Decision
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-[13px] font-semibold text-text-muted">
        <span className="tabular-nums">{formatChurchDate(c.contactedOn)}</span>
        {c.loggedByName ? ` · logged by ${c.loggedByName}` : ""}
      </p>
      {c.note ? (
        <p className="mt-2 whitespace-pre-wrap break-words border-l-2 border-divider pl-2 text-base" data-testid="contact-note">
          {c.note}
        </p>
      ) : null}
      {canCorrect ? (
        <>
          <div className="mt-1">
            <button
              type="button"
              className="px-0 text-[13px] font-semibold text-charcoal underline underline-offset-4 hover:decoration-2"
              aria-label={`Correct the ${contactWayLabel(c.way).toLowerCase()} contact of ${formatChurchDate(c.contactedOn)}`}
              onClick={() => setCorrecting(true)}
            >
              Correct
            </button>
          </div>
          <CorrectContactDialog key={correcting ? "correct-open" : "correct-closed"} open={correcting} onClose={() => setCorrecting(false)} contact={c} />
        </>
      ) : null}
    </li>
  );
}
