"use client";

// Takes a finished or stopped move back.

import { useState } from "react";
import { Card } from "@/components/display/card";
import type { TakeBackCounts } from "@/data/access/receipts-move";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, secondaryButton } from "@/components/controls/styles";
import { step } from "./api";
import { count, message } from "./move-wording";

export function TakeBack({ othersUse, counts, onDone }: { othersUse: boolean; counts: TakeBackCounts; onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const removable = counts.receipts + counts.trips + counts.usualTrips;
  if (!removable && !counts.kept && !counts.setup && !result) return null;
  const what = (c: TakeBackCounts) => `${count(c.receipts, "receipt")}, ${count(c.trips, "trip")} and ${count(c.usualTrips, "usual trip")}`;

  async function takeBack() {
    setPending(true);
    setError("");
    try {
      const done = await step<TakeBackCounts>("take-back");
      setResult(`Taken back: ${what(done)} were removed, with their files.${done.kept ? ` ${done.kept} changed since were kept.` : ""}`);
      setAsking(false);
      onDone();
    } catch (e) {
      setError(message(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card title="Take it back">
      <div className="flex max-w-[60ch] flex-col items-start gap-3">
        {result ? <p role="status">{result}</p> : null}
        {othersUse ? (
          <p>People besides the admins have Receipts now, so the move can’t be taken back.</p>
        ) : removable || counts.setup ? (
          <>
            <p>
              Removes what was moved and nobody has changed or handed in since: {what(counts)}, with their files.{counts.kept ? ` ${counts.kept} changed since stay.` : ""}
            </p>
            <button type="button" className={secondaryButton} onClick={() => setAsking(true)}>
              Take it back
            </button>
          </>
        ) : counts.kept ? (
          <p>Everything moved has been changed or handed in since, so it stays.</p>
        ) : null}
      </div>
      <Dialog open={asking} onClose={() => (pending ? undefined : setAsking(false))} title="Take the move back?">
        <div className="flex flex-col gap-3">
          <p>
            This removes {what(counts)} from the portal, with their files.{counts.kept ? ` ${counts.kept} changed since stay.` : ""} The old app keeps everything.
          </p>
          {error ? <ErrorBox>{error}</ErrorBox> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={secondaryButton} disabled={pending} onClick={() => setAsking(false)}>
              Keep it
            </button>
            <button type="button" className={primaryButton} disabled={pending} onClick={takeBack}>
              {pending ? "Removing…" : "Remove it"}
            </button>
          </div>
        </div>
      </Dialog>
    </Card>
  );
}
