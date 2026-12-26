"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { button } from "@/components/controls/styles";
import type { HandInSummary } from "@/data/access/receipts-hand-in";
import type { TripView } from "@/data/access/receipts-mileage";
import type { ActionResult } from "@/data/core/result";
import { summarizeTrips } from "@/data/receipts/mileage";
import { formatCents } from "@/data/receipts/money";
import type { DayRange } from "@/data/receipts/periods";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { emailMileageAction, handInMileageAction, takeBackAction } from "../hand-in/actions";
import { EMAIL_GONE, EmailButton, emailedWords, NO_ANSWER, SendsTo, usePressKey } from "../email-press";
import { big, HandInList, JustDone, Undone } from "../hand-in-parts";
import { useOpenPdf } from "../open-pdf";
import { miles, tripCount, unratedNote } from "../mileage-format";

/**
 * The period's mileage report (story 21.11), as the old app's "Make report". Making its PDF, or emailing it, hands in
 * the trips in it that have a rate and were not handed in yet. A spreadsheet never does.
 */

export type ReportSetup = {
  sendsTo: string[];
  /** Hand-ins of trips alone, newest first. */
  handIns: HandInSummary[];
  /** Opened by the address, from Home. */
  open: boolean;
};

type Done = { words: string; id: string | null; count: number; emailed: boolean; pdf: { href: string; title: string } };

const PDF_TITLE = "Mileage report";

export function MakeReport({ setup, trips, range, words, open, onClose }: { setup: ReportSetup; trips: TripView[]; range: DayRange; words: string; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [done, setDone] = useState<Done | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  const pdf = useOpenPdf();
  const press = usePressKey();

  const sum = summarizeTrips(trips.map((t) => ({ totalMilesX100: t.totalMiles, rate: t.rate })));
  const marks = trips.filter((t) => t.state === "to_hand_in" && t.rate !== null).length;
  const what = { ...range, tripIds: trips.map((t) => t.id), totalCents: sum.cents };
  const url = (kind: "pdf" | "xlsx" | "csv", made?: string | null) => `/receipts/mileage/report?${new URLSearchParams({ kind, ...range, ...(made === undefined ? {} : { made: made ?? "none" }) }).toString()}`;

  /** One at a time: a second press while the first is on its way does nothing. */
  function act<T>(run: () => Promise<ActionResult<T>>, after: (data: T) => void, { failed, lost = "Couldn’t save. Check your connection and try again." }: { failed?: () => void; lost?: string } = {}) {
    if (busy.current) return;
    busy.current = true;
    setError("");
    setMessage("");
    startTransition(async () => {
      const result = await run().catch(() => null);
      busy.current = false;
      setSending(false);
      if (result?.ok) after(result.data);
      else {
        failed?.();
        setError(result?.error.message ?? lost);
      }
      router.refresh();
    });
  }

  function finish(next: Done) {
    setDone(next);
    onClose();
    window.scrollTo({ top: 0 });
  }

  function makePdf(from: HTMLElement) {
    if (busy.current) return;
    const opening = pdf.start(from);
    act(
      () => handInMileageAction(what),
      (r) => {
        const file = { href: url("pdf", r.handInId), title: PDF_TITLE };
        finish({ words: r.marked ? `Handed in ${tripCount(r.marked)}.` : "Made the report. There was nothing in it to hand in.", id: r.handInId, count: r.marked, emailed: false, pdf: file });
        opening.open(file.href, file.title);
      },
      { failed: opening.cancel },
    );
  }

  function emailIt() {
    if (busy.current) return;
    const pressed = JSON.stringify(what);
    const key = press.keyFor(pressed);
    setSending(true);
    act(
      async () => {
        const result = await emailMileageAction({ ...what, key });
        press.answered(pressed, result);
        return result;
      },
      (r) => {
        if (r.unmarked === "save") return setError(emailedWords(r, "trip"));
        finish({ words: emailedWords(r, "trip"), id: r.handInId, count: r.marked, emailed: true, pdf: { href: url("pdf", r.unmarked ? undefined : r.handInId), title: PDF_TITLE } });
      },
      { lost: NO_ANSWER },
    );
  }

  const takeBack = (id: string, count: number, emailed: boolean) =>
    act(
      () => takeBackAction(id),
      () => {
        if (done?.id === id) setDone(null);
        setMessage(`Undone: ${count} back to not handed in.${emailed ? ` ${EMAIL_GONE}` : ""}`);
      },
    );

  return (
    <>
      {done ? <JustDone words={done.words} pending={pending} pdf={done.pdf} undo={done.id ? () => takeBack(done.id!, done.count, done.emailed) : undefined} /> : null}
      {message ? <Undone>{message}</Undone> : null}
      {error && !open ? <ErrorBox>{error}</ErrorBox> : null}
      <HandInList title="Handed in" most={5} asReport handIns={setup.handIns.filter((h) => h.id !== done?.id)} pending={pending} onTakeBack={(h) => takeBack(h.id, h.content.trips.length, h.emailed)} />

      <Dialog open={open} onClose={onClose} title="Make report" testId="make-report">
        <div className="flex flex-col gap-3">
          <div>
            <p className="text-3xl font-bold ui-amount">{formatCents(sum.cents)}</p>
            <p className="text-[15px] text-text-muted">{[miles(sum.totalMilesX100), tripCount(trips.length), words].filter(Boolean).join(" · ")}</p>
          </div>
          <p className="text-sm text-text-muted">Lists every trip in this period, with total miles and total reimbursement.</p>
          {sum.unrated > 0 ? <p className="text-[13px] font-semibold text-warning-text">{unratedNote(sum.unrated)}</p> : null}
          {error ? <ErrorBox>{error}</ErrorBox> : null}
          <div className="grid grid-cols-2 gap-2">
            <EmailButton sendsTo={setup.sendsTo} back="mileage" disabled={pending} sending={sending} onPress={emailIt} />
            <button type="button" className={big("primary")} disabled={pending} onClick={(e) => makePdf(e.currentTarget)}>
              PDF
            </button>
          </div>
          <p className="flex flex-col text-center text-[13px] text-text-muted">
            <SendsTo sendsTo={setup.sendsTo} back="mileage" />
            <span>{marks ? `${tripCount(marks)} will be marked handed in. You can undo this.` : "Nothing in it is left to hand in."}</span>
          </p>
          <p className="text-sm font-semibold">Spreadsheet (data only)</p>
          <div className="flex gap-2">
            {(
              [
                ["xlsx", "Excel"],
                ["csv", "CSV"],
              ] as const
            ).map(([kind, label]) => (
              <a key={kind} className={`${button({ variant: "secondary" })} flex-1`} href={url(kind)} download>
                {label}
              </a>
            ))}
          </div>
          <button type="button" className={`${button({ variant: "ghost" })} min-h-11 w-full`} onClick={onClose}>
            Close
          </button>
        </div>
      </Dialog>
      {pdf.view}
    </>
  );
}
