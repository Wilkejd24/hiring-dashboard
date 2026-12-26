"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { chipClass } from "@/components/display/chip";
import { button, input, select } from "@/components/controls/styles";
import type { LeftFile, LeftReceipt } from "@/data/access/leaving";
import type { ActionResult } from "@/data/core/result";
import { pickChartYear, yearOfDate } from "@/data/receipts/chart-year";
import { centsToInput, formatCents } from "@/data/receipts/money";
import { PdfPages, Zoom, Zoomable } from "@/components/files/pages-view";
import { dayWords } from "./words";
import { revokeShareLinkAction } from "@/app/(staff)/roles/share-link-actions";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { fillLeftReceiptAction, handInForAction } from "@/app/(staff)/settings/users/[id]/leaving-actions";

function useAct() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  return {
    error,
    pending,
    act(run: () => Promise<ActionResult<unknown>>, done: string, after?: () => void) {
      setError("");
      startTransition(async () => {
        const result = await run().catch(() => null);
        if (!result) return setError("Couldn’t save. Check your connection and try again.");
        if (!result.ok) {
          setError(result.error.message);
          return router.refresh();
        }
        after?.();
        announceSaved(done);
        router.refresh();
      });
    },
  };
}

export function HandInForButton({ userId, count, totalCents, financeInUse }: { userId: string; count: number; totalCents: number; financeInUse: boolean }) {
  const { error, pending, act } = useAct();
  return (
    <>
      <button type="button" className={`${button()} self-start`} disabled={pending} onClick={() => act(() => handInForAction(userId, { count, totalCents }), financeInUse ? "Handed in to Finance" : "Handed in")}>
        {pending ? "Handing in…" : "Hand in for them"}
      </button>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </>
  );
}

/** Turning a committee link off can't be undone, so it asks first, as on the role's page. */
export function TurnOffLink({ id, label, role }: { id: string; label: string; role: string }) {
  const [open, setOpen] = useState(false);
  const { error, pending, act } = useAct();
  return (
    <>
      <button type="button" className={button({ variant: "secondary", size: "sm" })} aria-label={`Turn off: ${label}, ${role}`} onClick={() => setOpen(true)}>
        Turn off
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Turn off “${label}”?`}>
        <p className="text-sm">The link stops working at once, for everyone who has it. It can’t be turned back on; create a new link instead.</p>
        {error ? (
          <div className="mt-3">
            <ErrorBox>{error}</ErrorBox>
          </div>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={button({ variant: "ghost" })} onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button type="button" className={button()} disabled={pending} onClick={() => act(() => revokeShareLinkAction(id), "Link turned off", () => setOpen(false))}>
            {pending ? "Turning off…" : "Turn off link"}
          </button>
        </div>
      </Dialog>
    </>
  );
}

const fileUrl = (f: LeftFile) => `/receipts/finance/files/${f.id}`;

/** The receipt's pictures, from the same address and checks as Finance's. */
function SeeReceipt({ files, what }: { files: LeftFile[]; what: string }) {
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState<string | null>(null);
  if (!files.length) return null;
  return (
    <>
      <button type="button" className={button({ variant: "ghost", size: "sm" })} aria-label={`See receipt: ${what}`} onClick={() => setOpen(true)}>
        See receipt
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={what}>
        {open ? (
          <div className="flex flex-col gap-3">
            {files.map((f, i) =>
              f.kind === "pdf" ? (
                <PdfPages key={f.id} url={fileUrl(f)} onZoom={setZoom} />
              ) : f.hasReadable || f.mediaType !== "image/heic" ? (
                <Zoomable key={f.id} src={`${fileUrl(f)}${f.hasReadable ? "?v=readable" : ""}`} alt={`${what}, page ${i + 1}`} onZoom={setZoom} />
              ) : (
                <a key={f.id} href={fileUrl(f)} download className="font-semibold text-accent">
                  Download the photo
                </a>
              ),
            )}
          </div>
        ) : null}
        <div className="mt-4 flex justify-end">
          <button type="button" className={button({ variant: "secondary" })} onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
        <Zoom src={zoom} onClose={() => setZoom(null)} />
      </Dialog>
    </>
  );
}

type Choice = { id: string; year: number; number: string; name: string };

function missing(r: LeftReceipt): string {
  if (r.problem === "account") return "No account";
  if (r.cents === null) return "No amount";
  return r.date === null ? "No date" : "Not checked";
}

export function LeftReceiptRow({ userId, receipt: r, accounts }: { userId: string; receipt: LeftReceipt; accounts: Choice[] }) {
  const what = [r.vendor || "Receipt", r.date ? dayWords(r.date) : ""].filter(Boolean).join(", ");
  return (
    <li className="flex flex-col gap-2 px-5 py-3 max-[759px]:px-4" data-testid="leaving-receipt">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-40">
          <span className="block text-base font-semibold [overflow-wrap:anywhere]">{r.vendor || "Receipt"}</span>
          <span className="block text-[13px] text-text-muted">
            {dayWords(r.date)} · {r.paidBy === "own" ? "Own money" : "Church card"}
            {r.accounts.length ? ` · ${r.accounts.map((a) => `${a.number} ${a.name}`).join(", ")}` : ""}
          </span>
          {r.note ? <span className="block text-[13px]">Sent back: {r.note}</span> : null}
        </div>
        {r.problem ? <span className={chipClass("warning")}>{missing(r)}</span> : null}
        {r.cents === null ? null : <span className="text-base font-semibold tabular-nums">{formatCents(r.cents)}</span>}
        <SeeReceipt files={r.files} what={what} />
      </div>
      {r.problem ? <Fill userId={userId} receipt={r} accounts={accounts} what={what} /> : null}
    </li>
  );
}

/** Finance fills in what is missing. */
function Fill({ userId, receipt: r, accounts, what }: { userId: string; receipt: LeftReceipt; accounts: Choice[]; what: string }) {
  const { error, pending, act } = useAct();
  const unchecked = r.problem === "check";
  const [date, setDate] = useState(r.date ?? "");
  const [total, setTotal] = useState(centsToInput(r.cents));
  const [paidBy, setPaidBy] = useState(r.paidBy);
  const split = r.accounts.length > 1;
  const year = pickChartYear([...new Set(accounts.map((a) => a.year))], yearOfDate(date));
  const chart = accounts.filter((a) => a.year === year);
  const [picked, setPicked] = useState(() => (split ? "" : (accounts.find((a) => a.year === year && a.number === r.accounts[0]?.number)?.id ?? "")));
  const accountId = chart.some((a) => a.id === picked) ? picked : "";
  useUnsavedGuard(useChanged({ date, total, paidBy, picked }) && !pending, "Discard your changes to this receipt?");
  const id = `fill-${r.id}`;
  const label = "flex min-w-0 flex-col gap-1 text-[13px] font-semibold";
  return (
    <details>
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-accent" aria-label={`Fill in: ${what}`}>
        Fill in
      </summary>
      <form
        className="flex flex-col gap-3 pt-2"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          act(() => fillLeftReceiptAction(userId, r.id, unchecked ? { date, total, paidBy, accountId } : { accountId }), "Saved");
        }}
      >
        <div className="grid gap-3 min-[760px]:grid-cols-2">
          {unchecked ? (
            <>
              <label className={label}>
                Total
                <input className={input} inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} />
              </label>
              <label className={label}>
                Date
                <input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
              <label className={label}>
                Paid with
                <select className={select} value={paidBy} onChange={(e) => setPaidBy(e.target.value as typeof paidBy)}>
                  <option value="own">Their own money</option>
                  <option value="church_card">Church card</option>
                </select>
              </label>
            </>
          ) : null}
          <label className={label} htmlFor={`${id}-account`}>
            Account
            <select id={`${id}-account`} className={select} value={accountId} onChange={(e) => setPicked(e.target.value)}>
              <option value="">{split ? "Keep the split" : "Choose an account"}</option>
              {chart.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.number} {a.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <button type="submit" className={`${button({ variant: "secondary" })} self-start`} disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
      </form>
    </details>
  );
}
