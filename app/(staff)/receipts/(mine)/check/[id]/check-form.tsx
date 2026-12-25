"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Card } from "@/app/ui/card";
import { Chip } from "@/app/ui/chip";
import { Check, Plus } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { SegmentedControl } from "@/app/ui/segmented-control";
import { link, textarea } from "@/app/ui/styles";
import type { ReceiptView, SaveReceiptInput } from "@/src/access/receipts-add";
import { pickChartYear, yearOfDate } from "@/src/receipts/chart-year";
import { PAYMENT_MAX, PURPOSE_MAX, SPLIT_MAX, VENDOR_MAX, shownState, type PaidBy } from "@/src/receipts/model";
import { centsToInput, formatCents, parseCents } from "@/src/receipts/money";
import { suggestAccounts } from "@/src/receipts/suggest";
import { normalizeVendor } from "@/src/receipts/vendor";
import { Dialog, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton, useChanged, useUnsavedGuard } from "../../../../roles/ui";
import { useSave } from "../../../../settings/receipts/use-save";
import { AddReceipt } from "../../../add-receipt";
import { requestReading } from "../../../queue";
import { WaitingUploads } from "../../../waiting-uploads";
import { dayWords } from "../../../words";
import { AccountPicker } from "./account-picker";
import { deleteReceiptAction, putBackReceiptAction, readReceiptAgainAction, saveReceiptAction } from "./actions";
import { Pictures } from "./pictures";

type Field = "vendor" | "date" | "total" | "tax" | "tip" | "paymentMethod" | "cardLast4" | "purpose" | "paidBy";
type Part = { number: string; amount: string };

const fromView = (v: ReceiptView): Record<Field, string> => ({
  vendor: v.vendor,
  date: v.date ?? "",
  total: centsToInput(v.totalCents),
  tax: centsToInput(v.taxCents),
  tip: centsToInput(v.tipCents),
  paymentMethod: v.paymentMethod ?? "",
  cardLast4: v.cardLast4 ?? "",
  purpose: v.purpose,
  paidBy: v.paidBy,
});

/** Asks for the reading while the receipt waits for one, then shows what came back. */
function useReading(view: ReceiptView) {
  const router = useRouter();
  const [stopped, setStopped] = useState(false);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (view.reading !== "pending" || !view.draft) return;
    let gone = false;
    let timer: number | undefined;
    const ask = async () => {
      const state = await requestReading(view.id);
      if (gone) return;
      if (state === "busy" || state === "pending") timer = window.setTimeout(() => void ask(), 2500);
      else if (state === null) setStopped(true);
      else router.refresh();
    };
    void ask();
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [view.id, view.reading, view.draft, view.stamp, asked, router]);
  return {
    stopped,
    retry: async () => {
      setStopped(false);
      if (view.reading !== "pending") await requestReading(view.id);
      setAsked((n) => n + 1);
      router.refresh();
    },
  };
}

function Label({ htmlFor, children, check }: { htmlFor: string; children: ReactNode; check?: boolean }) {
  return (
    <div className="mb-1 flex items-center justify-between gap-2">
      <label htmlFor={htmlFor} className="text-[13px] font-semibold text-text-muted">
        {children}
      </label>
      {check ? (
        <Chip variant="warning" data-testid={`check-${htmlFor}`}>
          Check this
        </Chip>
      ) : null}
    </div>
  );
}

const banner = "rounded-(--radius) px-3 py-2 text-sm font-semibold";
const chipClass = (on: boolean) =>
  `inline-flex min-h-11 items-center rounded-(--radius) border px-3 text-left text-sm ${on ? "border-text bg-text font-semibold text-surface" : "border-border-strong bg-surface text-text hover:bg-surface-subtle"}`;

/**
 * Story 19.10: a made-up receipt. Save gives what was filled in to `onSave` and nothing goes to the server; what would
 * upload, read or delete is not there.
 */
export type CheckPractice = { srcOf: (id: string) => string; back: string; onSave: (input: SaveReceiptInput) => void };

export function CheckReceipt({ view, userId, practice, financeInUse }: { view: ReceiptView; userId: string; practice?: CheckPractice; financeInUse: boolean }) {
  const router = useRouter();
  // Only what the person typed is kept here, so a reading that comes back later never replaces it.
  const [edits, setEdits] = useState<Partial<Record<Field, string>>>({});
  /** What a second reading filled in: the portal's words, not theirs. */
  const [filled, setFilled] = useState<Partial<Record<Field, string>>>({});
  const [editedParts, setParts] = useState<Part[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [now] = useState(() => Date.now());
  const reading = useReading(view);
  const save = useSave();
  const remove = useSave();
  const back = useSave();
  const again = useSave();
  const [readNote, setReadNote] = useState("");

  const read = fromView(view);
  const value = (field: Field) => edits[field] ?? read[field];
  const set = (field: Field, v: string) => setEdits((e) => ({ ...e, [field]: v }));
  const errors = save.error?.fields ?? {};
  // Story 21.12: as in the old app, a handed-in receipt can still be corrected while Finance is not in use.
  const handedIn = view.state !== "to_hand_in";
  const locked = handedIn && financeInUse;
  const correcting = handedIn && !financeInUse;

  /** The saved receipt read again, all pages. What is found fills the form, and Save keeps it. */
  function readAgain() {
    setReadNote("");
    let found: Partial<Record<Field, string>> | null = null;
    let state = "";
    again.save(
      async () => {
        const result = await readReceiptAgainAction(view.id);
        if (result.ok) {
          state = result.data.state;
          if (result.data.state === "ok") found = result.data.fields;
        }
        return result;
      },
      "Done",
      () => {
        if (found) {
          const fields: Partial<Record<Field, string>> = found;
          setEdits((e) => ({ ...e, ...fields }));
          setFilled((f) => ({ ...f, ...fields }));
          setReadNote("Read again. Check the fields, then press Save.");
          router.refresh();
        } else {
          setReadNote(state === "limit" ? "That is as many readings as there are for today." : state === "busy" ? "It is being read now. Try again in a moment." : "Couldn’t read it this time. Nothing changed.");
        }
      },
    );
  }

  /** Marked when the reading was unsure and the person has not touched the field. */
  const unsure = (field: Field, key: string, always = false) =>
    view.draft && view.reading === "ok" && edits[field] === undefined && (always || read[field] !== "") && (read[field] === "" || view.confidence[key] !== "high");

  const year = pickChartYear(view.years, yearOfDate(value("date")));
  const chart = view.accounts.filter((a) => a.year === year);
  const suggestions = suggestAccounts({ vendor: normalizeVendor(value("vendor")), accounts: chart, history: view.history, usage: view.usage, modelNumbers: view.modelNumbers, now });
  const savedParts = view.splits.flatMap((s) => {
    const account = view.accounts.find((a) => a.id === s.accountId);
    return account ? [{ number: account.number, amount: centsToInput(s.amountCents) }] : [];
  });
  const top = view.draft && view.reading !== "pending" ? chart.find((a) => a.id === suggestions[0]?.accountId) : undefined;
  const shownParts: Part[] = savedParts.length ? savedParts : [{ number: top?.number ?? "", amount: "" }];
  const parts: Part[] = editedParts ?? shownParts;
  // One part is the whole receipt, whatever amount an earlier split left in it.
  const partsOf = (list: Part[]) => (list.length === 1 ? list[0]!.number : list);
  const typedParts = useChanged(partsOf(parts), partsOf(shownParts));
  const typed = typedParts || (Object.keys(edits) as Field[]).some((f) => edits[f] !== (filled[f] ?? read[f]));
  useUnsavedGuard(typed && !locked && !practice && !save.pending && !remove.pending && !back.pending, "Discard your changes to this receipt?");
  const split = parts.length > 1;
  // A change to the parts answers what was wrong with them.
  const changeParts = (next: Part[]) => {
    setParts(next);
    save.setError(null);
  };
  const setPart = (i: number, change: Partial<Part>) => changeParts(parts.map((p, at) => (at === i ? { ...p, ...change } : p)));
  const missing = parts.filter((p) => p.number && !chart.some((a) => a.number === p.number));
  const total = parseCents(value("total"));
  const left = total === null ? null : total - parts.reduce((sum, p) => sum + (parseCents(p.amount) ?? 0), 0);
  const chips = suggestions.flatMap((s) => chart.find((a) => a.id === s.accountId && !a.retired) ?? []).slice(0, 3);
  const reason = !split && suggestions[0] && chart.find((a) => a.id === suggestions[0]!.accountId)?.number === parts[0]!.number ? suggestions[0].reason : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    const idOf = (number: string) => chart.find((a) => a.number === number)?.id ?? "";
    if (missing.length) {
      save.setError({ code: "invalid", message: "Check the fields marked below.", fields: { splits: `Choose an account from the ${year} chart.` } });
      return;
    }
    const splits = parts.map((p) => ({ accountId: idOf(p.number), amount: p.amount }));
    const input: SaveReceiptInput = {
      vendor: value("vendor"),
      date: value("date"),
      total: value("total"),
      tax: value("tax"),
      tip: value("tip"),
      paymentMethod: value("paymentMethod"),
      cardLast4: value("cardLast4"),
      purpose: value("purpose"),
      paidBy: value("paidBy") as PaidBy,
      splits: split ? splits : splits.filter((s) => s.accountId),
      suggestedAccountId: suggestions[0]?.accountId ?? null,
    };
    if (practice) return practice.onSave(input);
    save.save(
      () => saveReceiptAction(view.id, input),
      "Receipt saved",
      () => router.push("/receipts"),
    );
  }

  const text = (field: Field, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, check = false) => (
    <div className="min-w-0">
      <Label htmlFor={field} check={check}>
        {label}
      </Label>
      <input id={field} name={field} className={inputClass} value={value(field)} onChange={(e) => set(field, e.target.value)} disabled={locked} aria-invalid={errors[field] ? true : undefined} aria-describedby={errors[field] ? `${field}-error` : undefined} {...props} />
      <FieldError id={`${field}-error`} message={errors[field]} />
    </div>
  );

  const checkMore = unsure("tax", "tax") || unsure("tip", "tip") || unsure("paymentMethod", "payment_method") || unsure("cardLast4", "card_last4");

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1>{locked ? "Receipt" : view.draft ? "Check receipt" : "Edit receipt"}</h1>
        <Link href={practice?.back ?? "/receipts"} className={`${link} flex min-h-11 items-center text-sm`}>
          {locked || !view.draft ? "Back" : "Later"}
        </Link>
      </div>
      {practice ? null : <WaitingUploads userId={userId} />}
      <div className="grid items-start gap-4 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="flex min-w-0 flex-col gap-3 min-[900px]:sticky min-[900px]:top-4">
          <Pictures files={view.files} srcOf={practice?.srcOf} />
          {correcting ? <p className="text-[13px] text-text-muted">To add a photo or page, put it back first.</p> : null}
          {handedIn || practice ? null : <AddReceipt userId={userId} receiptId={view.id} className={`${secondaryButton} min-h-12 w-full justify-center border-dashed`} label={<><Plus size={16} />Add another photo or page</>} />}
        </div>
        <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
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
          {save.error ? <ErrorBox>{save.error.message}</ErrorBox> : null}

          <Card as="div" bodyClassName="flex flex-col gap-3 p-4">
            {text("vendor", "Where", { maxLength: VENDOR_MAX, autoComplete: "off" }, unsure("vendor", "vendor", true))}
            <div className="grid grid-cols-2 gap-3">
              {text("date", "Date", { type: "date" }, unsure("date", "date", true))}
              {text("total", "Total", { inputMode: "decimal" }, unsure("total", "total", true))}
            </div>
            <fieldset className="min-w-0" disabled={locked}>
              <legend className="mb-1 text-[13px] font-semibold text-text-muted">{split ? "Accounts" : "Account / category"}</legend>
              {reason ? <p className="mb-2 text-[13px] text-text-muted">{reason}</p> : null}
              {!split && chips.length ? (
                <div role="group" aria-label="Suggested accounts" className="mb-2 flex flex-wrap gap-2">
                  {chips.map((a, i) => (
                    <button key={a.id} type="button" aria-pressed={parts[0]!.number === a.number} className={chipClass(parts[0]!.number === a.number)} onClick={() => setPart(0, { number: a.number })}>
                      {i === 0 ? <span className="text-xs font-normal">Best:&nbsp;</span> : null}
                      {a.number} {a.name}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="flex flex-col gap-2">
                {parts.map((part, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <div className="min-w-0 flex-1 basis-48">
                      <AccountPicker label={split ? `Account, part ${i + 1}` : "Account"} value={part.number} accounts={chart} suggestions={suggestions} onChange={(number) => setPart(i, { number })} invalid={!!errors.splits} />
                    </div>
                    {split ? (
                      <>
                        <div className="w-28 shrink-0">
                          <input aria-label={`Amount, part ${i + 1}`} inputMode="decimal" className={inputClass} value={part.amount} onChange={(e) => setPart(i, { amount: e.target.value })} />
                        </div>
                        <button type="button" className={`${textButton} min-h-11`} onClick={() => changeParts(parts.filter((_, at) => at !== i))}>
                          Drop this part
                        </button>
                      </>
                    ) : null}
                  </div>
                ))}
              </div>
              {missing.map((p) => (
                <p key={p.number} className="mt-1 text-[13px] font-semibold text-warning-text">
                  {p.number} isn’t in the {year} chart. Please choose another account.
                </p>
              ))}
              {year !== null && value("date") && year !== yearOfDate(value("date")) ? <p className="mt-1 text-[13px] text-text-muted">Using the {year} chart of accounts.</p> : null}
              {split && left !== null ? (
                <p role="status" className="mt-1 text-[13px] font-semibold text-text-muted">
                  {left === 0 ? "Split adds up to the total." : left > 0 ? `${formatCents(left)} left to assign` : `${formatCents(-left)} over the total`}
                </p>
              ) : null}
              <FieldError id="splits-error" message={errors.splits} />
              {!split && !parts[0]!.number && !locked ? <p className="mt-1 text-[13px] text-text-muted">No account picked. You can still save it now and pick one later.</p> : null}
              {parts.length < SPLIT_MAX && !locked ? (
                <button
                  type="button"
                  className={`${textButton} -ml-3 min-h-11`}
                  onClick={() => changeParts(split ? [...parts, { number: "", amount: "" }] : [{ ...parts[0]!, amount: value("total") }, { number: "", amount: "" }])}
                >
                  {split ? "+ Add another part" : "Split across accounts"}
                </button>
              ) : null}
            </fieldset>
          </Card>
          <Card as="div" bodyClassName="px-4 py-1">
            <details open={checkMore || !!errors.purpose || !!errors.tax || !!errors.tip || !!errors.cardLast4 || undefined}>
              <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-accent">More details (note, paid with, items){checkMore ? ": check these" : ""}</summary>
              <div className="flex flex-col gap-3 pb-3 pt-1">
            <div>
              <Label htmlFor="purpose">Business purpose / notes</Label>
              <textarea id="purpose" rows={2} placeholder="Who was it for and why?" maxLength={PURPOSE_MAX} className={textarea} value={value("purpose")} onChange={(e) => set("purpose", e.target.value)} disabled={locked} />
              <FieldError id="purpose-error" message={errors.purpose} />
            </div>
            <div>
              <span className="mb-1 block text-[13px] font-semibold text-text-muted">Paid with</span>
              <SegmentedControl
                label="Paid with"
                selected={value("paidBy")}
                onSelect={(key) => !locked && set("paidBy", key)}
                segments={[
                  { key: "church_card", label: "Church card" },
                  { key: "own", label: "My own money" },
                ]}
              />
              <p className="mt-1 text-[13px] text-text-muted">“My own money” means the church pays you back.</p>
            </div>
                <div className="grid grid-cols-2 gap-3">
                  {text("tax", "Tax", { inputMode: "decimal" }, unsure("tax", "tax"))}
                  {text("tip", "Tip", { inputMode: "decimal" }, unsure("tip", "tip"))}
                  {text("paymentMethod", "Payment", { maxLength: PAYMENT_MAX, autoComplete: "off" }, unsure("paymentMethod", "payment_method"))}
                  {text("cardLast4", "Card last 4", { inputMode: "numeric", maxLength: 4, autoComplete: "off" }, unsure("cardLast4", "card_last4"))}
                </div>
                {view.lines.length ? (
                  <ul className="divide-y divide-divider text-sm" aria-label="Lines read from the receipt">
                    {view.lines.map((l, i) => (
                      <li key={i} className="flex justify-between gap-3 py-1.5">
                        <span className="min-w-0 break-words">
                          {l.quantity !== null && l.quantity !== 1 ? `${l.quantity} × ` : ""}
                          {l.description}
                        </span>
                        <span className="tabular-nums">{formatCents(l.amountCents)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {view.canRead && !view.draft && !handedIn && !practice && view.files.length ? (
                  <div className="flex flex-col items-center gap-1">
                    <button type="button" className={`${secondaryButton} min-h-11`} disabled={again.pending} onClick={readAgain}>
                      {again.pending ? "Reading…" : "Read again with all pages"}
                    </button>
                    {again.error ? <ErrorBox>{again.error.message}</ErrorBox> : null}
                    {readNote ? (
                      <p role="status" className="text-[13px] text-text-muted">
                        {readNote}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {locked || practice ? null : (
                  <button type="button" className={`${textButton} min-h-11 self-center`} onClick={() => setAsking(true)}>
                    {view.draft ? "Discard" : "Delete receipt"}
                  </button>
                )}
              </div>
            </details>
          </Card>
          {locked ? null : (
            <button type="submit" className={`${primaryButton} min-h-12 w-full`} data-guide="save" disabled={save.pending}>
              {save.pending ? "Saving…" : "Save"}
            </button>
          )}
        </form>
      </div>
      <Dialog open={asking} onClose={() => setAsking(false)} title="Delete this receipt?" testId="delete-receipt-dialog">
        <p className="text-sm">
          The receipt and its files are removed. This can’t be undone.
          {correcting ? " It also leaves what you handed in; a PDF already made or emailed doesn’t change." : ""}
        </p>
        {remove.error ? <ErrorBox>{remove.error.message}</ErrorBox> : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={secondaryButton} onClick={() => setAsking(false)}>
            Keep it
          </button>
          <button type="button" className={primaryButton} disabled={remove.pending} onClick={() => remove.save(() => deleteReceiptAction(view.id), "Receipt deleted", () => router.push("/receipts"))}>
            Delete
          </button>
        </div>
      </Dialog>
    </section>
  );
}
