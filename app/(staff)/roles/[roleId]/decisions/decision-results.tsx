/** What shows after Send: each candidate's result, and Cancel all while messages are still held. */
import type { Dispatch, SetStateAction } from "react";
import Link from "@/components/controls/link";
import type { DecisionResult, DecisionResultKind } from "@/data/access/messages";
import type { DecidedOutcome } from "@/data/comms/model";
import { outcomeLabel } from "@/data/hiring/model";
import { chipClass, type ChipVariant } from "@/components/display/chip";
import { CancelAllButton } from "../../held-controls";
import type { Recipient } from "./decision-batch-model";

export type SentResults = { outcome: DecidedOutcome; list: DecisionResult[]; batchIds: string[] };

const CHIP_WRAP = "h-auto! min-h-[22px] whitespace-normal! py-0.5";

/** What a listed row shows after Send: the server's result, or one of the screen's own (not sent). */
type RowResult = DecisionResultKind | "not_selected";

/** E05-REQ-37: each recipient's result in words (skipped ones say why). */
const RESULT_TEXT: Record<RowResult, string> = {
  sent: "Sent",
  failed: "Failed",
  sending: "Sending, not confirmed",
  scheduled: "Scheduled: goes in 5 minutes",
  cancelled: "Cancelled",
  not_selected: "Not selected",
  no_email: "Skipped: No email address",
  already_told: "Skipped: Already told",
  by_choice: "Skipped: You chose to send nothing",
  in_progress: "Skipped: A decision message is already sending",
  unconfirmed: "Skipped: A previous decision message wasn't confirmed. Check their profile.",
  not_in_role: "Skipped: No longer in this role",
  not_decided: "Skipped: Its outcome changed",
  id_mismatch: "Skipped: This message id doesn't match. Reload the page.",
  invalid: "Skipped",
  error: "Not sent: something went wrong",
  stopped: "Not sent: you no longer have permission to send",
};

const RESULT_VARIANT: Partial<Record<RowResult, ChipVariant>> = {
  sent: "success",
  failed: "danger",
  sending: "warning",
  scheduled: "warning",
};

export function DecisionResults({
  results,
  setResults,
  cancelNote,
  setCancelNote,
  recipients,
  roleId,
  roleTitle,
}: {
  results: SentResults;
  setResults: Dispatch<SetStateAction<SentResults | null>>;
  cancelNote: string | null;
  setCancelNote: (note: string) => void;
  recipients: Recipient[];
  roleId: string;
  roleTitle: string;
}) {
  const byId = new Map(results.list.map((r) => [r.applicationId, r]));
  // E09-REQ-16: while any message of this batch is still held, one Cancel all stops the rest.
  const heldUntil = results.list.reduce<Date | null>((latest, r) => {
    if (r.result !== "scheduled" || !r.sendAfter) return latest;
    const at = new Date(r.sendAfter);
    return latest && latest > at ? latest : at;
  }, null);
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="decision-results">
        <h2 className="text-lg">Results: {outcomeLabel(results.outcome)}</h2>
        {!heldUntil && cancelNote ? (
          <p role="status" className="mt-2 text-sm" data-testid="decision-cancelled">
            {cancelNote}
          </p>
        ) : null}
        {heldUntil ? (
          <div className="mt-2">
            <CancelAllButton
              batchIds={results.batchIds}
              roleId={roleId}
              sendAfter={heldUntil}
              onCancelled={(note) => {
                setCancelNote(note);
                setResults((prev) => (prev ? { ...prev, list: prev.list.map((r) => (r.result === "scheduled" ? { ...r, result: "cancelled" } : r)) } : prev));
              }}
            />
          </div>
        ) : null}
        <table className="mt-2 w-full text-left text-sm">
          <caption className="sr-only">Results by candidate</caption>
          <tbody>
          {recipients
            .filter((r) => r.outcome === results.outcome)
            .map((r) => {
              const res = byId.get(r.applicationId);
              const kind: RowResult = res?.result ?? (!r.hasEmail ? "no_email" : r.unconfirmed ? "unconfirmed" : "not_selected");
              return (
                <tr key={r.applicationId} className="border-t border-divider first:border-t-0" data-testid="decision-result">
                  <td className="py-2.5 pr-3 align-top font-semibold">
                  <Link href={`/roles/${roleId}/applications/${r.applicationId}`} className="text-text no-underline hover:underline hover:underline-offset-4">
                    {r.personName}
                  </Link>
                  </td>
                  <td className="py-2.5 align-top">
                  <span className={`${chipClass(RESULT_VARIANT[kind] ?? "neutral")} ${CHIP_WRAP}`} data-testid="decision-result-status">
                    {RESULT_TEXT[kind]}
                    {kind === "invalid" && res?.message ? `: ${res.message}` : ""}
                  </span>
                  {res?.repeated ? <span className="ml-2 text-sm text-text-muted">Already sent from this screen.</span> : null}
                  {kind === "failed" ? <span className="ml-2 text-sm text-text-muted">Try again from the profile.</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p>
        <Link href={`/roles/${roleId}`} className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
          Back to {roleTitle}
        </Link>
      </p>
    </div>
  );
}
