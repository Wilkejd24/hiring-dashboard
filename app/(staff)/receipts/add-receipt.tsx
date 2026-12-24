"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { Camera, Plus, Upload } from "@/app/ui/icons";
import { RECEIPT_ACCEPT, RECEIPT_MAX_FILES } from "@/src/receipts/model";
import { Dialog, ErrorBox, primaryButton, secondaryButton } from "../roles/ui";
import { keep, refusalOf, requestReading, send, type Waiting } from "./queue";

/**
 * "Add receipt": the camera or files (story 21.2). Several files can be one receipt (its pages) or several receipts;
 * the person says which. One receipt goes to its check page once it is up; without a connection the photo waits on
 * the phone (`waiting-uploads.tsx`). With `receiptId`, the files are more pages of that receipt.
 */
export function AddReceipt({ userId, receiptId, label, className }: { userId: string; receiptId?: string; label: ReactNode; className: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [several, setSeveral] = useState<File[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  const close = () => {
    setOpen(false);
    setSeveral(null);
    setNote(null);
    setProblems([]);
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
    setProblems(bad);
    if (!good.length) return;
    if (good.length === 1) await upload([good]);
    else if (receiptId) await upload([good.slice(0, RECEIPT_MAX_FILES)]);
    else setSeveral(good);
  }

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {label}
      </button>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" data-testid="receipt-camera" onChange={(e) => void chosen(e.currentTarget)} />
      <input ref={picker} type="file" accept={RECEIPT_ACCEPT} multiple className="hidden" data-testid="receipt-files" onChange={(e) => void chosen(e.currentTarget)} />
      <Dialog open={open} onClose={() => !busy && close()} title={receiptId ? "Add another photo or page" : "Add a receipt"} testId="add-receipt-dialog">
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
              <button type="button" className={`${primaryButton} min-h-12`} onClick={() => camera.current?.click()}>
                <Camera size={18} />
                Take a photo
              </button>
              <button type="button" className={`${secondaryButton} min-h-12`} onClick={() => picker.current?.click()}>
                {receiptId ? <Plus size={18} /> : <Upload size={18} />}
                Choose a file or photo
              </button>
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
