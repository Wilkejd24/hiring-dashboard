"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { Camera, Car, Upload } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { RECEIPT_ACCEPT, RECEIPT_FULL, RECEIPT_MAX_FILES } from "@/data/receipts/model";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, secondaryButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { keep, refusalOf, requestReading, send, type Waiting } from "./queue";

/**
 * "Add receipt": the camera or files (story 21.2). Several files can be one receipt (its pages) or several receipts;
 * the person says which. One receipt goes to its check page once it is up; without a connection the photo waits on
 * the phone (`waiting-uploads.tsx`). With `receiptId`, the files are more pages of that receipt.
 */

/** The + in the middle of the phone's bar. */
export const quickAdd =
  "fixed bottom-[calc(18px+env(safe-area-inset-bottom))] left-1/2 z-31 grid size-15 -translate-x-1/2 place-items-center rounded-full border-4 border-surface bg-accent text-on-accent shadow-pop hover:bg-accent-hover disabled:cursor-not-allowed min-[760px]:hidden";

/** Story 19.10: nothing is opened, taken or sent. A choice that is not given can't be pressed. */
export type AddPractice = { hint: string; onPhoto?: () => void; onTrip?: () => void };

export function AddReceipt({
  userId,
  receiptId,
  held = 0,
  label,
  ariaLabel,
  className,
  trip,
  style,
  ids = "receipt",
  practice,
}: {
  userId: string;
  receiptId?: string;
  /** The files that receipt has already. */
  held?: number;
  label: ReactNode;
  ariaLabel?: string;
  className: string;
  /** Where "Log a trip" goes; the choice is left out without it. */
  trip?: string;
  style?: React.CSSProperties;
  /** Tells apart the test ids of the + in the phone bar from those of a page's own button. */
  ids?: "receipt" | "quick";
  practice?: AddPractice;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [several, setSeveral] = useState<File[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const button = useRef<HTMLButtonElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  useUnsavedGuard(several !== null, "Discard the files you chose?");

  const close = () => {
    setOpen(false);
    setSeveral(null);
    setNote(null);
    setProblems([]);
  };

  const leave = (then?: () => void) => {
    close();
    then?.();
  };

  async function upload(groups: File[][]) {
    setSeveral(null);
    setBusy(true);
    setNote(null);
    // All of them are on the phone before the first is sent.
    const items: Waiting[] = [];
    for (const files of groups) items.push(await keep(userId, files, receiptId, receiptId !== undefined));
    const refused: string[] = [];
    let waiting = false;
    for (const item of items) {
      const sent = await send(item);
      if (sent.state === "waiting") waiting = true;
      else if (sent.state === "refused") refused.push(sent.message);
      else if (sent.read && items.length > 1) void requestReading(item.receiptId);
    }
    setBusy(false);
    setProblems((p) => [...p, ...refused]);
    if (waiting) {
      setNote("No connection, so the photo is saved on this phone. It will upload by itself when you’re back online.");
      return;
    }
    if (refused.length) return;
    close();
    if (items.length === 1 && !receiptId) router.push(`/receipts/check/${items[0]!.receiptId}`);
    else router.refresh();
  }

  async function chosen(input: HTMLInputElement) {
    const files = [...(input.files ?? [])];
    input.value = "";
    if (!files.length) return;
    setProblems([]);
    const good: File[] = [];
    const bad: string[] = [];
    for (const file of files) {
      const refusal = await refusalOf(file);
      if (refusal) bad.push(`${file.name}: ${refusal}`);
      else good.push(file);
    }
    // Too many pages are turned down as a whole, never cut short.
    if (receiptId && held + good.length > RECEIPT_MAX_FILES) return setProblems([...bad, RECEIPT_FULL]);
    setProblems(bad);
    if (!good.length) return;
    if (good.length === 1 || receiptId) await upload([good]);
    else setSeveral(good);
  }

  return (
    <>
      <button ref={button} type="button" className={className} aria-label={ariaLabel} style={style} data-guide={ids === "quick" ? "quick-add" : "add"} data-opens onClick={() => setOpen(true)}>
        {label}
      </button>
      {practice ? null : (
        <>
          <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" data-testid={`${ids}-camera`} onChange={(e) => void chosen(e.currentTarget)} />
          <input ref={picker} type="file" accept={RECEIPT_ACCEPT} multiple className="hidden" data-testid={`${ids}-files`} onChange={(e) => void chosen(e.currentTarget)} />
        </>
      )}
      <Dialog from={ids === "quick" ? button : undefined} open={open} onClose={() => !busy && close()} title={receiptId ? "Add another photo or page" : "Add"} testId={ids === "quick" ? "quick-add-dialog" : "add-receipt-dialog"}>
        <div className="flex flex-col gap-3">
          {problems.length ? (
            <ErrorBox>
              {problems.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </ErrorBox>
          ) : null}
          {note ? (
            <p role="status" className="rounded-(--radius) bg-warning-bg px-3 py-2 text-sm font-semibold text-warning-text">
              {note}
            </p>
          ) : null}
          {busy ? (
            <p role="status" className="py-4 text-center text-sm font-semibold">
              Uploading…
            </p>
          ) : several ? (
            <>
              <p className="text-sm">You chose {several.length} files. Are they one receipt, or one each?</p>
              {several.length <= RECEIPT_MAX_FILES ? (
                <button type="button" className={primaryButton} onClick={() => void upload([several])}>
                  One receipt, {several.length} pages
                </button>
              ) : null}
              <button type="button" className={secondaryButton} onClick={() => void upload(several.map((f) => [f]))}>
                {several.length} receipts
              </button>
            </>
          ) : (
            <>
              {practice ? <p className="rounded-(--radius) bg-inverse px-3 py-2 text-sm font-semibold text-on-inverse">{practice.hint}</p> : null}
              <Choice guide="photo" disabled={practice && !practice.onPhoto} icon={<Camera size={20} />} tone="bg-accent text-on-accent" title="Take a photo of a receipt" sub="Opens the camera" onClick={() => (practice ? leave(practice.onPhoto) : camera.current?.click())} />
              {practice ? (
                <Choice guide="trip" disabled={!practice.onTrip} icon={<Car size={20} />} tone="bg-text text-surface" title="Log a trip" sub="Miles you drove for ministry" onClick={() => leave(practice.onTrip)} />
              ) : trip ? (
                <Link href={trip} className={choice} onClick={close}>
                  <ChoiceBody icon={<Car size={20} />} tone="bg-text text-surface" title="Log a trip" sub="Miles you drove for ministry" />
                </Link>
              ) : null}
              <Choice disabled={practice && !practice.onPhoto} icon={<Upload size={20} />} tone="bg-surface-sunken text-text" title="Choose a file or photo" sub="PDF, emailed receipt, or your library" onClick={() => (practice ? leave(practice.onPhoto) : picker.current?.click())} />
              <p className="text-[13px] text-text-muted">JPEG, PNG, HEIC or PDF, up to 25 MB each.</p>
            </>
          )}
          {busy ? null : (
            <button type="button" className={secondaryButton} onClick={close}>
              {note ? "OK" : "Cancel"}
            </button>
          )}
        </div>
      </Dialog>
    </>
  );
}

const choice =
  "flex min-h-16 w-full items-center gap-4 rounded-(--radius-lg) border border-border bg-surface p-3 text-left text-base font-semibold text-text no-underline not-disabled:hover:bg-surface-subtle hover:no-underline disabled:cursor-not-allowed disabled:opacity-50";

function ChoiceBody({ icon, tone, title, sub }: { icon: ReactNode; tone: string; title: string; sub: string }) {
  return (
    <>
      <span aria-hidden="true" className={`grid size-11 shrink-0 place-items-center rounded-(--radius) ${tone}`}>
        {icon}
      </span>
      <span>
        {title}
        <span className="block text-[13px] font-normal text-text-muted">{sub}</span>
      </span>
    </>
  );
}

function Choice({ onClick, guide, disabled, ...body }: { icon: ReactNode; tone: string; title: string; sub: string; onClick: () => void; guide?: string; disabled?: boolean }) {
  return (
    <button type="button" className={choice} data-guide={guide} disabled={disabled} onClick={onClick}>
      <ChoiceBody {...body} />
    </button>
  );
}
