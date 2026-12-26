/** What the check page says above its fields: handed in, being read, possible duplicates and the like. */

import { useRouter } from "next/navigation";
import { Check } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { link, textButton } from "@/components/controls/styles";
import type { ReceiptView } from "@/data/access/receipts-add";
import { shownState } from "@/data/receipts/model";
import { formatCents } from "@/data/receipts/money";
import { ErrorBox } from "@/components/forms/form-messages";
import type { useSave } from "../../../../settings/receipts/use-save";
import { dayWords } from "@/components/receipts/words";
import { putBackReceiptAction } from "./actions";
import type { useReading } from "./use-reading";

const banner = "rounded-(--radius) px-3 py-2 text-sm font-semibold";

export function CheckNotices({ view, financeInUse, locked, correcting, back, reading, saveError }: { view: ReceiptView; financeInUse: boolean; locked: boolean; correcting: boolean; back: ReturnType<typeof useSave>; reading: ReturnType<typeof useReading>; saveError: string | undefined }) {
  const router = useRouter();
  return (
    <>
      {locked ? (
        <p className={`${banner} bg-neutral-bg text-neutral-text`}>
          {shownState(view.state, financeInUse) === "handed_in" && view.handedInDay ? `Handed in ${dayWords(view.handedInDay)}, so it can’t be changed. ` : "This receipt has been handed in, so it can’t be changed. "}
          {view.state === "handed_in" ? (
            <Link href="/receipts/hand-in" className={link}>
              Undo or get the PDF
            </Link>
          ) : null}
        </p>
      ) : null}
      {correcting ? (
        <div className={`${banner} flex flex-col items-start gap-1 bg-neutral-bg text-neutral-text`} data-testid="correcting">
          <p>{view.handedInDay ? `Handed in ${dayWords(view.handedInDay)}. ` : "Handed in. "}You can still correct it. A PDF already made or emailed doesn’t change.</p>
          <div className="flex flex-wrap items-center gap-x-4">
            <Link href="/receipts/hand-in" className="inline-flex min-h-11 items-center underline">
              Undo or get the PDF
            </Link>
            <button type="button" className="min-h-11 underline" disabled={back.pending} onClick={() => back.save(() => putBackReceiptAction(view.id), "Put back", () => router.refresh())}>
              Put back to not handed in
            </button>
          </div>
        </div>
      ) : null}
      {back.error ? <ErrorBox>{back.error.message}</ErrorBox> : null}
      {view.sentBackNote ? <p className={`${banner} bg-warning-bg text-warning-text`}>Sent back: {view.sentBackNote}</p> : null}
      {view.draft && view.reading === "pending" && !reading.stopped ? (
        <p role="status" className={`${banner} bg-neutral-bg text-neutral-text`}>
          Reading receipt… you can start filling in fields.
        </p>
      ) : null}
      {view.draft && view.reading === "ok" ? (
        <p role="status" className={`${banner} flex items-center gap-2 bg-success-bg text-success-text`}>
          <Check size={16} className="shrink-0" />
          We read this receipt. Check the four fields below; anything we weren’t sure of is highlighted.
        </p>
      ) : null}
      {view.draft && (view.reading === "failed" || reading.stopped) ? (
        <div role="status" className={`${banner} flex flex-wrap items-center justify-between gap-2 bg-warning-bg text-warning-text`}>
          <span>Couldn’t read this receipt automatically. Fill it in yourself, or try again.</span>
          <button type="button" className={textButton} onClick={() => void reading.retry()}>
            Try reading again
          </button>
        </div>
      ) : null}
      {view.draft && view.reading === "skipped" ? <p className={`${banner} bg-neutral-bg text-neutral-text`}>Automatic reading is off. Fill in the fields below.</p> : null}
      {view.sameFile ? (
        <p className={`${banner} bg-warning-bg text-warning-text`} data-testid="same-file">
          You added this same file before{view.sameFile.vendor ? `: ${view.sameFile.vendor}, ${dayWords(view.sameFile.date)}` : ""}.{" "}
          <Link href={`/receipts/check/${view.sameFile.id}`} className="underline">
            Show the earlier one
          </Link>
          . Saving keeps both.
        </p>
      ) : null}
      {!view.sameFile && view.sameReceipt && view.draft ? (
        <p className={`${banner} bg-warning-bg text-warning-text`}>
          Possible duplicate: you already have one from the same place, day and total.{" "}
          <Link href={`/receipts/check/${view.sameReceipt.id}`} className="underline">
            Show it
          </Link>
          .
        </p>
      ) : null}
      {view.draft && view.totalsDifferenceCents !== null ? (
        <p className={`${banner} bg-warning-bg text-warning-text`}>
          Check the amounts: line items + tax + tip are off from the total by {formatCents(Math.abs(view.totalsDifferenceCents))}. Nothing was changed.
        </p>
      ) : null}
      {saveError !== undefined ? <ErrorBox>{saveError}</ErrorBox> : null}
    </>
  );
}
