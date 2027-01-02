"use client";

/** The check page of one receipt: what the person sees, types and saves. */

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Card } from "@/components/display/card";
import { Plus } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { link, inputClass, primaryButton, secondaryButton } from "@/components/controls/styles";
import type { ReceiptView, SaveReceiptInput } from "@/data/access/receipts-add";
import { pickChartYear, yearOfDate } from "@/data/receipts/chart-year";
import { VENDOR_MAX, type PaidBy } from "@/data/receipts/model";
import { centsToInput, parseCents } from "@/data/receipts/money";
import { suggestAccounts } from "@/data/receipts/suggest";
import { normalizeVendor } from "@/data/receipts/vendor";
import { FieldError } from "@/components/forms/form-messages";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { useSave } from "@/components/forms/use-save";
import { AddReceipt } from "@/components/receipts/add-receipt";
import { WaitingUploads } from "../../../waiting-uploads";
import { readReceiptAgainAction, saveReceiptAction } from "./actions";
import { Pictures } from "./pictures";
import { CheckNotices } from "./check-notices";
import { AccountSplit } from "./account-split";
import { MoreDetails } from "./more-details";
import { DeleteReceiptDialog } from "./delete-receipt-dialog";
import { fromView, Label, type Field, type Part } from "./check-fields";
import { useReading } from "./use-reading";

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
          {handedIn || practice ? null : <AddReceipt userId={userId} receiptId={view.id} held={view.files.length} className={`${secondaryButton} min-h-12 w-full justify-center border-dashed`} label={<><Plus size={16} />Add another photo or page</>} />}
        </div>
        <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
          <CheckNotices view={view} financeInUse={financeInUse} locked={locked} correcting={correcting} back={back} reading={reading} saveError={save.error?.message} />

          <Card as="div" bodyClassName="flex flex-col gap-3 p-4">
            {text("vendor", "Where", { maxLength: VENDOR_MAX, autoComplete: "off" }, unsure("vendor", "vendor", true))}
            <div className="grid grid-cols-2 gap-3">
              {text("date", "Date", { type: "date" }, unsure("date", "date", true))}
              {text("total", "Total", { inputMode: "decimal" }, unsure("total", "total", true))}
            </div>
            <AccountSplit locked={locked} parts={parts} chart={chart} chips={chips} reason={reason} suggestions={suggestions} year={year} date={value("date")} total={value("total")} left={left} missing={missing} error={errors.splits} changeParts={changeParts} setPart={setPart} />
          </Card>
          <MoreDetails view={view} locked={locked} handedIn={handedIn} practising={!!practice} checkMore={checkMore} errors={errors} value={value} set={set} unsure={unsure} text={text} again={again} readNote={readNote} readAgain={readAgain} onDelete={() => setAsking(true)} />
          {locked ? null : (
            <button type="submit" className={`${primaryButton} min-h-12 w-full`} data-guide="save" disabled={save.pending}>
              {save.pending ? "Saving…" : "Save"}
            </button>
          )}
        </form>
      </div>
      <DeleteReceiptDialog id={view.id} open={asking} onClose={() => setAsking(false)} correcting={correcting} remove={remove} />
    </section>
  );
}
