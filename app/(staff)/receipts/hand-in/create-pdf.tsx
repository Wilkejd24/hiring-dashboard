"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Card } from "@/components/display/card";
import Link from "@/components/controls/link";
import { button, select } from "@/components/controls/styles";
import type { HandInScreen } from "@/data/access/receipts-hand-in";
import type { ActionResult } from "@/data/core/result";
import { handInTotals, many, type HandInReceipt } from "@/data/receipts/hand-in-model";
import { formatCents } from "@/data/receipts/money";
import { ErrorBox } from "@/components/forms/form-messages";
import { useOpenPdf } from "../open-pdf";
import { emailReceiptsAction, handInAction, takeBackAction } from "./actions";
import { EMAIL_GONE, EmailButton, emailedWords, NO_ANSWER, SendsTo, usePressKey } from "../email-press";
import { big, exportUrl, HandInList, JustDone, MAX_EXPORT, ReceiptRow, Undone, type HandInPractice } from "../hand-in-parts";

/**
 * Handing in as the old app did (story 21.11), while Finance is not in use. Receipts only: Create PDF or Email it, and
 * what is in the PDF is marked handed in, with Undo. Trips have their own report on the Mileage page.
 */

type Done = { words: string; more?: string; id: string | null; count: number; emailed: boolean; pdf?: { href: string; title: string } };

const OFFLINE = "Couldn’t save. Check your connection and try again.";

function notReadyWords(receipts: HandInReceipt[], tickedAnyway: number): string {
  const check = receipts.filter((r) => r.problem === "check").length;
  const account = receipts.filter((r) => r.problem === "account").length - tickedAnyway;
  return [
    account ? `${many(account, "receipt")} ${account === 1 ? "needs" : "need"} an account. Pick one below, or leave ${account === 1 ? "it" : "them"} unticked to hand in later.` : "",
    check ? `${many(check, "receipt")} ${check === 1 ? "needs" : "need"} checking first.` : "",
    tickedAnyway ? `${tickedAnyway} ticked without an account.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function CreatePdf({ data, sendsTo, practice }: { data: HandInScreen; sendsTo: string[]; practice?: HandInPractice }) {
  const router = useRouter();
  const { receipts } = data;
  const mayTick = receipts.filter((r) => r.problem !== "check");
  // What the person ticked or unticked themselves. The rest starts ticked when it has an account.
  const [picks, setPicks] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [done, setDone] = useState<Done | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [summaryPage, setSummaryPage] = useState(true);
  const [order, setOrder] = useState<"date" | "account">("date");
  const [mark, setMark] = useState(true);
  const [sending, setSending] = useState(false);
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  const pdf = useOpenPdf();
  const press = usePressKey();

  const isTicked = (r: HandInReceipt) => r.problem !== "check" && (picks.get(r.id) ?? r.problem === null);
  const chosen = receipts.filter(isTicked);
  const totals = handInTotals(chosen, []);
  const allTicked = chosen.length === mayTick.length;
  const words = notReadyWords(receipts, chosen.filter((r) => r.problem).length);
  // The one just made is shown at the top, with its own Undo.
  const earlier = data.waiting.filter((h) => h.id !== done?.id && h.content.receipts.length > 0);


  /** One at a time: a second press while the first is on its way does nothing. */
  function act<T>(run: () => Promise<ActionResult<T>>, after: (data: T) => void, { failed, lost = OFFLINE }: { failed?: () => void; lost?: string } = {}) {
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
      if (!practice) router.refresh();
    });
  }

  function finish(next: Done) {
    setDone(next);
    setPicks(new Map());
    window.scrollTo({ top: 0 });
    practice?.onDone();
  }

  const options: Record<string, string> = { ...(summaryPage ? {} : { summary: "0" }), ...(order === "account" ? { sort: "account" } : {}) };
  // Too many ids for an address: then only everything that starts ticked can be asked for.
  const plainAll = mayTick.every((r) => (r.problem === null) === isTicked(r));
  const picked: Record<string, string> = chosen.length > MAX_EXPORT ? { all: "receipts" } : { receipts: chosen.map((r) => r.id).join(",") };
  const canExport = chosen.length > 0 && (chosen.length <= MAX_EXPORT || plainAll);
  const title = many(chosen.length, "receipt");

  function createPdf(from: HTMLElement) {
    if (practice) return finish({ words: `Handed in ${title}.`, id: null, count: chosen.length, emailed: false });
    if (busy.current) return;
    if (!mark) {
      if (!canExport) return setError(`Tick up to ${MAX_EXPORT} at a time.`);
      return pdf.start(from).open(exportUrl({ ...options, ...picked, kind: "pdf" }), title);
    }
    const opening = pdf.start(from);
    act(
      () => handInAction({ receiptIds: chosen.map((r) => r.id), tripIds: [], totalCents: totals.totalCents, asBefore: true }),
      (r) => {
        // Made from the hand-in, so that it holds what was marked.
        const file = { href: exportUrl({ ...options, kind: "pdf", handIn: r.handInId }), title: many(r.count, "receipt") };
        const more = r.unprinted ? `${many(r.unprinted, "receipt")} ${r.unprinted === 1 ? "has a picture" : "have pictures"} the PDF can’t show. Send ${r.unprinted === 1 ? "it" : "them"} to the office yourself, or undo this and add ${r.unprinted === 1 ? "a new picture" : "new pictures"}.` : undefined;
        finish({ words: `Handed in ${many(r.count, "receipt")}.`, more, id: r.handInId, count: r.count, emailed: false, pdf: file });
        opening.open(file.href, file.title);
      },
      { failed: opening.cancel },
    );
  }

  function emailIt() {
    if (practice) return finish({ words: emailedWords({ sentTo: sendsTo, count: chosen.length, marked: chosen.length, handInId: null, unmarked: null }, "receipt"), id: null, count: chosen.length, emailed: true });
    if (busy.current) return;
    const what = { receiptIds: chosen.map((r) => r.id), totalCents: totals.totalCents, summary: summaryPage, order, mark };
    const pressed = JSON.stringify(what);
    const key = press.keyFor(pressed);
    setSending(true);
    act(
      async () => {
        const result = await emailReceiptsAction({ ...what, key });
        press.answered(pressed, result);
        return result;
      },
      (r) => {
        if (r.unmarked === "save") return setError(emailedWords(r, "receipt"));
        finish({ words: emailedWords(r, "receipt"), id: r.handInId, count: r.count, emailed: true, ...(r.handInId ? { pdf: { href: exportUrl({ ...options, kind: "pdf", handIn: r.handInId }), title: many(r.count, "receipt") } } : {}) });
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
    <section className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1>Hand in</h1>
        <Link href={practice?.back ?? "/receipts"} className="inline-flex min-h-11 items-center text-base font-semibold text-accent">
          {done ? "Done" : "Cancel"}
        </Link>
      </div>

      {done ? <JustDone words={done.words} more={done.more} pending={pending} pdf={done.pdf} undo={done.id ? () => takeBack(done.id!, done.count, done.emailed) : undefined} /> : null}
      {message ? <Undone>{message}</Undone> : null}
      {error ? <ErrorBox>{error}</ErrorBox> : null}

      {receipts.length === 0 ? (
        done ? null : (
          <Card>
            <div className="py-4 text-center">
              <p className="text-base font-semibold">Nothing to hand in</p>
              <p className="mt-1 text-sm text-text-muted">Everything you’ve added has been handed in. Mileage has its own report on the Mileage page.</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <Link href="/receipts" className={button({ variant: "secondary" })}>
                  Back to My receipts
                </Link>
                <Link href="/receipts/mileage" className={button({ variant: "secondary" })}>
                  Go to Mileage
                </Link>
              </div>
            </div>
          </Card>
        )
      ) : (
        <>
          {words ? <p className="rounded-(--radius) bg-warning-bg px-3 py-2 text-sm font-semibold text-warning-text">{words}</p> : null}
          <div className="flex items-center justify-between gap-3">
            <h2>Choose what to hand in</h2>
            <button type="button" className={`${button({ variant: "ghost" })} min-h-11`} onClick={() => setPicks(new Map(mayTick.map((r) => [r.id, !allTicked])))}>
              {allTicked ? "Untick all" : "Select all"}
            </button>
          </div>
          <Card className="overflow-hidden" bodyClassName="p-0">
            <ul aria-label="Receipts" className="divide-y divide-divider">
              {receipts.map((r) => (
                <ReceiptRow
                  key={r.id}
                  receipt={r}
                  data={data}
                  mayTick={r.problem !== "check"}
                  ticked={isTicked(r)}
                  onToggle={() => setPicks(new Map(picks).set(r.id, !isTicked(r)))}
                  pick={(run) => act(run, () => setPicks((p) => new Map([...p].filter(([id]) => id !== r.id))))}
                >
                  {isTicked(r) ? <p className="mt-1.5 text-[13px] font-semibold text-warning-text">Ticked without an account: its page will say “No account”.</p> : null}
                </ReceiptRow>
              ))}
            </ul>
          </Card>
          <Card>
            <details>
              <summary className="min-h-11 cursor-pointer content-center text-base font-semibold text-accent">More options</summary>
              <div className="mt-3 flex flex-col gap-3">
                <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                  <input type="checkbox" className="size-5 accent-accent" checked={summaryPage} onChange={(e) => setSummaryPage(e.target.checked)} />
                  Include a summary page
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  Order
                  <select className={select} value={order} onChange={(e) => setOrder(e.target.value as "date" | "account")}>
                    <option value="date">By date</option>
                    <option value="account">Grouped by account</option>
                  </select>
                </label>
                <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                  <input type="checkbox" className="size-5 accent-accent" checked={mark} onChange={(e) => setMark(e.target.checked)} />
                  Mark them handed in
                </label>
                <p className="text-sm font-semibold">Spreadsheet (data only)</p>
                {practice ? (
                  <p className="text-sm text-text-muted">There is no file to get in practice.</p>
                ) : canExport ? (
                  <div className="flex gap-2">
                    {(["csv", "xlsx"] as const).map((kind) => (
                      <a key={kind} className={`${button({ variant: "secondary" })} flex-1`} href={exportUrl({ ...options, ...picked, kind })} download>
                        {kind.toUpperCase()}
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-text-muted">{chosen.length ? `Tick up to ${MAX_EXPORT} at a time.` : "Tick something first."}</p>
                )}
              </div>
            </details>
          </Card>
        </>
      )}

      <HandInList title="Handed in" most={5} handIns={earlier} pending={pending} onTakeBack={(h) => takeBack(h.id, h.content.receipts.length + h.content.trips.length, h.emailed)} />

      {mayTick.length ? (
        <>
          <div aria-hidden="true" className="h-56 min-[760px]:hidden" />
          <div data-testid="hand-in-actions" className="z-10 border-t border-border bg-surface px-4 py-3 max-[759px]:fixed max-[759px]:inset-x-0 max-[759px]:bottom-[var(--tabbar-h)] max-[759px]:pb-6 min-[760px]:sticky min-[760px]:bottom-0 min-[760px]:rounded-(--radius-lg) min-[760px]:border">
            <p className="mb-2 text-center text-base font-bold tabular-nums" data-testid="hand-in-total">
              {chosen.length ? `${title} · ${formatCents(totals.totalCents)}` : "Tick something to hand in"}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <EmailButton sendsTo={sendsTo} back="hand-in" disabled={pending || !chosen.length} sending={sending} onPress={emailIt} />
              <button type="button" className={big("primary")} data-guide="hand-in" disabled={pending || !chosen.length} onClick={(e) => createPdf(e.currentTarget)}>
                Create PDF
              </button>
            </div>
            <p className="mt-1.5 flex flex-col text-center text-[13px] text-text-muted">
              <SendsTo sendsTo={sendsTo} back="hand-in" practice={!!practice} />
              <span data-testid="hand-in-split">
                Church card {formatCents(totals.cardCents)} · Pay me back {formatCents(totals.ownCents)}
              </span>
              <span>{mark ? "They’ll be marked handed in. You can undo this." : "Nothing will be marked handed in."}</span>
            </p>
          </div>
        </>
      ) : null}
      {pdf.view}
    </section>
  );
}
