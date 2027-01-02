"use client";

import { Chip } from "@/components/display/chip";
import { button, secondaryButton } from "@/components/controls/styles";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { cancelBatchAction, cancelMessageAction, sendNowAction } from "./message-actions";
import { announceSaved } from "@/components/display/saved-message";
import { shownStatus } from "@/components/messages/message-status-announcement";
import { ErrorBox } from "@/components/forms/form-messages";
import { CONNECTION } from "@/components/forms/connection-error";

const said = (data: object | undefined) => data && shownStatus(data as Parameters<typeof shownStatus>[0]);

/**
 * Story 9.4 (E09-REQ-11..13, 16, AD-E9-4): a message waits 5 minutes as Scheduled. These controls show the
 * countdown and offer Cancel and Send now; the countdown runs on the page from the server's `sendAfter`, so a
 * reload recomputes it. When it reaches zero the page refreshes now and then until the tick has sent the message.
 */

/** Whole seconds left until `until` (never negative), re-read every second. */
export function useSecondsLeft(until: Date | string): number {
  const target = new Date(until).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [target]);
  return Math.max(0, Math.ceil((target - now) / 1000));
}

/** `4:07`: minutes and seconds. */
export function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** After the hold ends the tick sends within a minute: look again every 15 seconds until the row changes. */
function useRefreshWhileOverdue(overdue: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!overdue) return;
    const id = window.setInterval(() => router.refresh(), 15_000);
    return () => window.clearInterval(id);
  }, [overdue, router]);
}

/** One Scheduled message: "Sending in 4:07", Cancel and Send now (Cancel and Send now only for someone who can send). */
export function HeldMessageActions({ messageId, sendAfter, canSend }: { messageId: string; sendAfter: Date | string; canSend: boolean }) {
  const seconds = useSecondsLeft(sendAfter);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  useRefreshWhileOverdue(seconds === 0);

  function run(action: (id: string) => Promise<{ ok: boolean; data?: object; error?: { message: string } }>, done: string) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action(messageId);
        if (!result.ok) setError(result.error?.message ?? CONNECTION);
        else if (said(result.data) === "failed") setError("The message couldn't be sent. Use Try again below.");
        else if (said(result.data) === "sending") setError("The message is recorded; sending isn't confirmed yet.");
        else announceSaved(done);
      } catch {
        setError(CONNECTION);
      }
    });
  }

  return (
    <>
      <p className="mt-1 text-sm" data-testid="message-held">
        {seconds > 0 ? (
          <>
            Sending in <Chip variant="warning" className="tabular-nums" suppressHydrationWarning>{clock(seconds)}</Chip>. You can still cancel it.
          </>
        ) : (
          "Sending now…"
        )}
      </p>
      {canSend ? (
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <button type="button" className={button({ variant: "ghost" })} disabled={pending} onClick={() => run(cancelMessageAction, "Message cancelled")}>
            Cancel message
          </button>
          <button type="button" className={button({ variant: "ghost" })} disabled={pending} onClick={() => run(sendNowAction, "Message sent")}>
            Send now
          </button>
        </div>
      ) : null}
      {error ? (
        <div className="mt-2">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
    </>
  );
}

/** E09-REQ-16: one Cancel all for a decision batch while any of its messages is still held. */
export function CancelAllButton({ batchIds, roleId, sendAfter, onCancelled }: { batchIds: string[]; roleId: string; sendAfter: Date | string; onCancelled: (note: string) => void }) {
  const seconds = useSecondsLeft(sendAfter);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (done) return <p role="status" className="text-sm" data-testid="decision-cancelled">{done}</p>;
  if (seconds === 0) return <p className="text-sm" data-testid="decision-releasing">The hold is over. These messages are being sent now.</p>;
  return (
    <div className="flex flex-col gap-2" data-testid="decision-held">
      <p className="text-sm">
        These messages go in <span className="tabular-nums font-semibold" suppressHydrationWarning>{clock(seconds)}</span>. Until then you can cancel the ones still waiting.
      </p>
      <div>
        <button
          type="button"
          className={`${secondaryButton} min-h-11`}
          disabled={pending}
          onClick={() => {
            setError(null);
            startTransition(async () => {
              try {
                const result = await cancelBatchAction(batchIds, roleId);
                if (result.ok) {
                  const n = result.data.cancelled;
                  const note = n === 0 ? "Nothing was left to cancel." : `${n} ${n === 1 ? "message" : "messages"} cancelled.`;
                  setDone(note);
                  if (n > 0) onCancelled(note);
                  announceSaved(n === 0 ? "Nothing was left to cancel" : "Messages cancelled");
                } else setError(result.error.message);
              } catch {
                setError(CONNECTION);
              }
            });
          }}
        >
          Cancel all
        </button>
      </div>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </div>
  );
}
