"use client";

// The one confirm step before people in the batch are chosen to be sent nothing.

import { useState, useTransition } from "react";
import { Dialog } from "@/components/dialogs/dialog";
import { button, textButton } from "@/components/controls/styles";
import { ErrorBox } from "@/components/forms/form-messages";
import { CONNECTION } from "@/components/forms/connection-error";
import { noMessageAction } from "../../no-message-actions";
import type { Recipient } from "./decision-batch-model";

export function NoMessageConfirm({ picked, onClose, onDone }: { picked: Recipient[]; onClose: () => void; onDone: (doneIds: string[]) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const count = picked.length === 1 ? picked[0].personName : `${picked.length} people`;
  function confirm() {
    setError(null);
    start(async () => {
      try {
        const results = await noMessageAction(picked.map((r) => r.applicationId));
        const done = results.filter((r) => r.ok).map((r) => r.applicationId);
        onDone(done);
        const refused = results.filter((r) => !r.ok);
        if (refused.length === 0) return onClose();
        setError(refused.map((r) => `${picked.find((p) => p.applicationId === r.applicationId)?.personName}: ${r.note}`).join(" "));
      } catch {
        setError(CONNECTION);
      }
    });
  }
  return (
    <Dialog open onClose={() => (pending ? undefined : onClose())} title={`Send nothing to ${count}?`} testId="no-message-confirm">
      <p className="text-base">No email is sent, and you won’t be reminded to tell them.</p>
      <ul className="m-0 mt-2 max-h-40 list-disc overflow-y-auto pl-5 text-sm">
        {picked.map((r) => (
          <li key={r.applicationId}>{r.personName}</li>
        ))}
      </ul>
      {error ? (
        <div className="mt-3">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={textButton} disabled={pending} onClick={onClose}>
          {error ? "Close" : "Cancel"}
        </button>
        <button type="button" className={button({ variant: "primary" })} disabled={pending} onClick={confirm}>
          {pending ? "Saving…" : "Don’t send anything"}
        </button>
      </div>
    </Dialog>
  );
}
