/** Everything that can be done to one receipt of the list, in a sheet. */

import { useState, useTransition } from "react";
import Link from "@/components/controls/link";
import { button } from "@/components/controls/styles";
import type { ReceiptListRow } from "@/data/access/receipts-add";
import type { ActionResult } from "@/data/core/result";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { announceSaved } from "@/components/display/saved-message";
import { handInAction } from "../hand-in/actions";
import { deleteReceiptAction, putBackReceiptAction, setReceiptPaidByAction } from "./check/[id]/actions";
import { big, choice } from "./filter-sheet";
import { amount, subOf, titleOf } from "./row-words";

/** Every action of a row, so nothing is swipe-only: paid with, open, delete. */
export function MoreSheet({ row, financeInUse, step, onStep, onClose, onDone }: { row: ReceiptListRow; financeInUse: boolean; step: "more" | "delete"; onStep: (s: "more" | "delete") => void; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const open = row.state === "to_hand_in";
  const mine = open || !financeInUse;
  const checked = !row.draft && row.totalCents !== null && row.date !== null;
  // Story 21.11: as in the old app, only Finance needs the account.
  const ready = checked && (row.accounts.length > 0 || !financeInUse);

  function act(run: () => Promise<ActionResult<unknown>>, done: string, after?: () => void) {
    setError("");
    startTransition(async () => {
      const result = await run().catch(() => null);
      if (!result) return setError("Couldn’t save the change. Check your connection and try again.");
      if (!result.ok) return setError(result.error.message);
      announceSaved(done);
      after?.();
      onDone();
    });
  }

  return (
    <Dialog open onClose={onClose} title={`${titleOf(row)} · ${amount(row.totalCents)}`} testId="receipt-sheet">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-text-muted">{subOf(row)}</p>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        {step === "delete" ? (
          <>
            <p className="text-base font-semibold">Delete this receipt? Its photos are deleted too.</p>
            {open ? null : <p className="text-sm text-text-muted">It also leaves what you handed in. A PDF already made or emailed doesn’t change.</p>}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={big("danger")} disabled={pending} onClick={() => act(() => deleteReceiptAction(row.id), "Deleted", onClose)}>
                Delete
              </button>
              <button type="button" className={big("secondary")} disabled={pending} onClick={() => onStep("more")}>
                Keep
              </button>
            </div>
          </>
        ) : (
          <>
            {open ? (
              <div>
                <p id="sheet-status" className="mb-1.5 text-sm font-semibold">
                  Status
                </p>
                <div role="group" aria-labelledby="sheet-status" className="flex flex-wrap gap-2">
                  <button type="button" aria-pressed="true" className={choice(true)}>
                    Not handed in
                  </button>
                  {/* As the old app: this one receipt can be handed in from here (story 21.4). */}
                  <button type="button" aria-pressed="false" className={`${choice(false)} disabled:opacity-50`} disabled={pending || !ready} onClick={() => act(() => handInAction({ receiptIds: [row.id], tripIds: [], totalCents: row.totalCents! }), "Handed in", onClose)}>
                    Handed in
                  </button>
                </div>
                {ready ? null : <p className="mt-1.5 text-[13px] text-text-muted">{checked || financeInUse ? "It needs an account before it can be handed in." : "Check it before it can be handed in."}</p>}
              </div>
            ) : mine ? (
              <div>
                <p id="sheet-status" className="mb-1.5 text-sm font-semibold">
                  Status
                </p>
                <div role="group" aria-labelledby="sheet-status" className="flex flex-wrap gap-2">
                  <button type="button" aria-pressed="false" className={choice(false)} disabled={pending} onClick={() => act(() => putBackReceiptAction(row.id), "Put back", onClose)}>
                    Not handed in
                  </button>
                  <button type="button" aria-pressed="true" className={choice(true)}>
                    Handed in
                  </button>
                </div>
                <p className="mt-1.5 text-[13px] text-text-muted">A PDF already made or emailed doesn’t change.</p>
              </div>
            ) : null}
            {mine ? (
              <div>
                <p id="sheet-paid" className="mb-1.5 text-sm font-semibold">
                  Paid with
                </p>
                <div role="group" aria-labelledby="sheet-paid" className="flex flex-wrap gap-2">
                  {(
                    [
                      ["church_card", "Church card"],
                      ["own", "My own money"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={row.paidBy === key}
                      className={choice(row.paidBy === key)}
                      disabled={pending}
                      onClick={() => row.paidBy !== key && act(() => setReceiptPaidByAction(row.id, key), "Saved")}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <Link href={`/receipts/check/${row.id}`} className={big("secondary")}>
              Open receipt
            </Link>
            {mine ? (
              <button type="button" className={big("secondary")} onClick={() => onStep("delete")}>
                Delete
              </button>
            ) : null}
            <button type="button" className={`${button({ variant: "ghost" })} min-h-11 w-full`} onClick={onClose}>
              Close
            </button>
          </>
        )}
      </div>
    </Dialog>
  );
}
