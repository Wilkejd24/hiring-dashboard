/** The candidates who still need a message of the chosen outcome, with their ticks and the Send button. */
import Link from "@/components/controls/link";
import type { DecidedOutcome } from "@/data/comms/model";
import { outcomeLabel } from "@/data/hiring/model";
import { chipClass } from "@/components/display/chip";
import { TriangleAlert } from "@/components/icons/icons";
import { button, primaryButton } from "@/components/controls/styles";
import { OutcomeBadge } from "@/components/candidate/badges";
import { ErrorBox } from "@/components/forms/form-messages";
import { sendable, type Recipient } from "./decision-batch-model";

export function DecisionRecipientList({
  roleId,
  outcome,
  listed,
  ticked,
  toggle,
  sending,
  error,
  toSend,
  subject,
  body,
  onNothing,
}: {
  roleId: string;
  outcome: DecidedOutcome;
  listed: Recipient[];
  ticked: Set<string>;
  toggle: (id: string, on: boolean) => void;
  sending: boolean;
  error: string | null;
  toSend: Recipient[];
  subject: string;
  body: string;
  /** Asks to send these people nothing (Declined only). */
  onNothing: (picked: Recipient[]) => void;
}) {
  const nothing = outcome === "declined";
  const picked = listed.filter((r) => sendable(r) && ticked.has(r.applicationId));
  return (
    <div className="flex flex-col gap-3 rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="decision-recipients">
      <h2 className="text-lg">{outcomeLabel(outcome)}: still need a decision message</h2>
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Candidates who still need a decision message</caption>
        <tbody>
        {listed.map((r) => (
          <tr key={r.applicationId} className="border-t border-divider first:border-t-0" data-testid="decision-recipient">
            <td className="py-2.5 pr-3 align-top">
            {sendable(r) ? (
              <label className="flex min-h-9 items-center gap-2 text-sm max-[759px]:min-h-11">
                <input
                  type="checkbox"
                  checked={ticked.has(r.applicationId)}
                  disabled={sending}
                  onChange={(e) => toggle(r.applicationId, e.target.checked)}
                />
                <b>{r.personName}</b>
              </label>
            ) : (
              <b className="pl-6 text-sm">{r.personName}</b>
            )}
            </td>
            <td className="py-2.5 pr-3 align-top">
            <OutcomeBadge outcome={r.outcome} />
            </td>
            <td className="py-2.5 align-top">
            {r.hasEmail ? null : (
              <span className={chipClass("warning")} data-testid="decision-no-email">
                <TriangleAlert size={12} />No email address
              </span>
            )}
            {!r.hasEmail && nothing ? (
              <button type="button" className={`${button({ variant: "ghost", size: "sm" })} max-[759px]:min-h-11`} disabled={sending} onClick={() => onNothing([r])}>
                Don’t remind me to tell them
              </button>
            ) : null}
            {r.hasEmail && r.unconfirmed ? (
              <span className="block text-sm" data-testid="decision-unconfirmed">
                <TriangleAlert size={14} className="mr-1 inline align-text-bottom" />A previous decision message wasn&apos;t confirmed, so it can&apos;t be sent from here.{" "}
                <Link href={`/roles/${roleId}/applications/${r.applicationId}`} className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
                  Check their profile
                </Link>
              </span>
            ) : null}
            </td>
          </tr>
        ))}
        </tbody>
      </table>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Link data-cancel href={`/roles/${roleId}`} className={button({ variant: "ghost" })}>
          Cancel
        </Link>
        {nothing ? (
          <button type="button" className={button({ variant: "secondary" })} disabled={sending || picked.length === 0} onClick={() => onNothing(picked)}>
            Don’t send anything
          </button>
        ) : null}
        <button type="submit" className={primaryButton} disabled={sending || toSend.length === 0 || subject.trim() === "" || body.trim() === ""}>
          {sending ? "Sending…" : `Send to ${toSend.length}`}
        </button>
      </div>
      {sending ? (
        <p role="status" className="text-sm text-text-muted">
          Sending… this can take a minute.
        </p>
      ) : null}
    </div>
  );
}
