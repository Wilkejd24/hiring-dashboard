"use client";

// The dialog that declines the selected candidates.

import { useState } from "react";
import Link from "@/components/controls/link";
import { button, link, inputClass } from "@/components/controls/styles";
import { Dialog } from "@/components/dialogs/dialog";
import { LaterOrNothing } from "@/components/candidate/later-or-nothing";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { bulkDeclineAction } from "./bulk-actions";
import { Footer } from "./bulk-footer";
import { Names } from "./bulk-name-list";
import { Results } from "./bulk-results";
import { people, useRun, type DialogProps } from "./use-bulk-run";

export function DeclineDialog({ picked, roleId, canSend, onClose, onDone }: DialogProps & { roleId: string; canSend: boolean }) {
  const [reason, setReason] = useState("");
  const [noMessage, setNoMessage] = useState(false);
  const { progress, outcomes, run } = useRun(onDone);
  useUnsavedGuard(reason.trim() !== "" && !progress && !outcomes, "Discard your unsaved reason?");
  return (
    <Dialog open onClose={() => (progress ? undefined : onClose())} title={outcomes ? "Decline: done" : `Decline ${people(picked.length)}`} testId="bulk-decline-dialog">
      {outcomes ? (
        <Results outcomes={outcomes} doneLabel="Declined" onClose={onClose}>
          {outcomes.some((o) => o.ok) ? (
            <p className="text-sm" data-testid="bulk-tell">
              {noMessage ? "No email is sent, and you won’t be reminded to tell them." : "Nobody has been told yet."}{" "}
              {canSend && !noMessage ? (
                <Link href={`/roles/${roleId}/decisions`} className={link}>
                  Send decision messages
                </Link>
              ) : null}
            </p>
          ) : null}
        </Results>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!reason.trim()) return;
            void run(picked, async (p) => {
              const result = await bulkDeclineAction(p.id, reason, noMessage);
              return result.ok ? { ok: true } : { ok: false, note: result.error.fields?.reason ?? result.error.message };
            });
          }}
        >
          <p className="text-sm">No email is sent now.</p>
          <Names list={picked} testId="bulk-names" />
          <div>
            <label htmlFor="bulk-decline-reason" className="mb-1 block text-sm font-semibold">
              Reason
            </label>
            <textarea id="bulk-decline-reason" rows={3} maxLength={1000} className={inputClass} value={reason} disabled={progress !== null} onChange={(e) => setReason(e.target.value)} />
            <p className="mt-1 text-sm text-text-muted">Required. The same reason is saved in each history.</p>
          </div>
          <LaterOrNothing legend="Tell them" nothing={noMessage} onChange={setNoMessage} disabled={progress !== null} />
          <Footer progress={progress} verb="Declining" onClose={onClose}>
            <button type="submit" className={button({ variant: "danger" })} disabled={progress !== null || reason.trim() === ""}>
              Decline {picked.length}
            </button>
          </Footer>
        </form>
      )}
    </Dialog>
  );
}
