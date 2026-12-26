/** Sends a report's PDF by email once, and marks what it held only after the email service has taken it. */

import { eq } from "drizzle-orm";
import { messageEmail } from "@/data/comms/email-body";
import { errorFields } from "@/data/core/log";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { getDb, type Tx } from "@/data/platform/db";
import { EmailKeyUsedError, EmailRefusedError, sendToSeveral } from "@/data/platform/email";
import { readHandIns } from "@/data/receipts/hand-in";
import { PacketFileError, PacketTooBigError } from "@/data/receipts/packet";
import { sendsTo } from "@/data/receipts/report-emails";
import { receiptHandIn } from "@/data/receipts/schema";
import { takeReportEmail } from "@/data/receipts/search-limit";
import { readReportEmails } from "@/data/receipts/settings";
import type { Actor, UserActor } from "./index";
import { financeInUseTx } from "./receipts-finance";
import { CLOSED, FINANCE_NOW, run } from "./receipts-hand-in";

/**
 * The largest PDF that is emailed: about 40 photos added since story 21.12, about 20 older ones. A Worker has 128 MB for
 * everything, the portal itself holds about 70 of them, and emailing 8 MB of photos takes about 45. Smaller photos make
 * that room hold more of them, not the file any larger. Measured in tests/measure/report-email-memory.mjs. The email
 * service itself would take 40 MB.
 */
export const EMAIL_PDF_BYTES = 8 * 1024 * 1024;
const EMAIL_TIMEOUT_MS = 30_000;

// --- Emailing ---------------------------------------------------------------------

export type Emailed = {
  /** Null when an earlier try had sent it: where reports go may have changed since. */
  sentTo: string[] | null;
  /** Receipts, or trips, in the PDF. */
  count: number;
  marked: number;
  handInId: string | null;
  /** It went, but could not be marked: something in it changed meanwhile, or the save failed (the same press again marks it). */
  unmarked: "changed" | "save" | null;
};

export const EMAIL_WORDS = {
  tooBig: "This is too big to email in one go. Untick some, or create the PDF and send it yourself.",
  noAddress: "Add where reports go in “Send reports to” first.",
  limit: "That is a lot of emails. Try again in an hour, or create the PDF and send it yourself.",
  refused: "The email service refused it. Check the addresses in “Send reports to”.",
  // Also when it took too long, so it may have gone.
  down: "The email service didn’t answer, so it may or may not have gone. Press Email it again in a minute, with the same things in it: it won’t send twice.",
  used: "An earlier try may already have gone. Look for your copy before you send it again.",
  unread: "Couldn’t make the PDF. Try again in a minute.",
  noPage: (receipt: string) => `The picture or PDF of ${receipt} can’t be put in the email. Try again in a minute. If it happens again, add a new picture to that receipt, or untick it.`,
};

export type Report = {
  kind: "receipts" | "mileage";
  count: number;
  subject: string;
  text: string;
  filename: string;
  /** What the PDF is made from, to tell whether it changed while the email was on its way. */
  print: string;
  /** The PDF as base64, in pieces; null when it is too big. */
  pdf: () => Promise<string[] | null>;
};

/** `load` gives the report, or why not; `after` it was marked, to compare. `mark` hands it in; null leaves everything as it is. */
type EmailWork = {
  /** How many the press asked for. */
  count: number;
  load: (tx: Tx, actor: UserActor, after: boolean) => Promise<Report | { refused: string }>;
  mark: ((tx: Tx, actor: UserActor) => Promise<{ handInId: string | null; count: number } | { refused: string }>) | null;
};

export async function emailReport(actor: Actor | null, key: string, work: EmailWork): Promise<ActionResult<Emailed>> {
  type Ready = { report: Report; to: string[]; cc: string[]; replyTo: string; userId: string };
  type Start = ActionResult<{ ready: Ready } | { done: Emailed }>;
  const start = await run<Start>(
    actor,
    "receipts.use",
    "receipt_report.email_started",
    null,
    async (tx, a) => {
      if (await financeInUseTx(tx)) return fail("finance", FINANCE_NOW);
      const to = sendsTo(await readReportEmails(tx, a.userId));
      // This press has done its work already: its answer was lost on the way.
      const before = async (): Promise<Start | null> => {
        const [mine] = await tx.select({ ownerId: receiptHandIn.ownerId, state: receiptHandIn.state }).from(receiptHandIn).where(eq(receiptHandIn.id, key));
        if (!mine) return null;
        const [handIn] = mine.ownerId === a.userId && mine.state !== "taken_back" ? await readHandIns(tx, { id: key, ownerId: a.userId }) : [];
        if (!handIn) return fail("used", EMAIL_WORDS.used);
        const marked = handIn.content.receipts.length + handIn.content.trips.length;
        return ok({ done: { sentTo: null, count: work.count, marked, handInId: key, unmarked: null } });
      };
      const done = await before();
      if (done) return done;
      if (!to.length) return fail("no_address", EMAIL_WORDS.noAddress);
      const report = await work.load(tx, a, false);
      // Pressed twice: the other one may have handed them in between the two reads.
      if ("refused" in report) return (await before()) ?? fail("changed", report.refused);
      return ok({ ready: { report, to, cc: to.includes(a.email.toLowerCase()) ? [] : [a.email], replyTo: a.email, userId: a.userId } });
    },
    (r) => (!r.ok ? { reason: r.error.code } : "ready" in r.data ? { kind: r.data.ready.report.kind, count: r.data.ready.report.count, addresses: r.data.ready.to.length } : { again: true }),
  );
  if (!start) return fail("not_found", CLOSED);
  if (!start.ok) return start;
  if ("done" in start.data) return ok(start.data.done);
  const { report, to, cc, replyTo, userId } = start.data.ready;

  const failed = async (code: string, message: string) => {
    await run(actor, "receipts.use", "receipt_report.email_failed", null, async () => ({ ok: true }), () => ({ kind: report.kind, count: report.count, reason: code }));
    return fail<Emailed>(code, message);
  };
  if (!(await takeReportEmail(getDb(), userId))) return failed("limit", EMAIL_WORDS.limit);
  try {
    let pdf: string[] | null;
    try {
      pdf = await report.pdf();
    } catch (error) {
      if (error instanceof PacketFileError) return await failed("no_page", EMAIL_WORDS.noPage(error.receipt));
      if (!(error instanceof PacketTooBigError)) {
        console.error("receipt_report.pdf_failed", errorFields(error));
        return await failed("pdf", EMAIL_WORDS.unread);
      }
      pdf = null;
    }
    if (pdf === null) return await failed("too_big", EMAIL_WORDS.tooBig);
    const { text, html } = messageEmail("", report.subject, report.text);
    await sendToSeveral({
      to,
      ...(cc.length ? { cc } : {}),
      replyTo,
      subject: report.subject,
      text,
      html,
      idempotencyKey: `receipt-report:${userId}:${key}`,
      attachments: [{ filename: report.filename, contentType: "application/pdf", base64: pdf }],
      timeoutMs: EMAIL_TIMEOUT_MS,
    });
  } catch (error) {
    console.error("receipt_report.email_failed", errorFields(error));
    if (error instanceof EmailKeyUsedError) return failed("used", EMAIL_WORDS.used);
    return error instanceof EmailRefusedError ? failed("refused", EMAIL_WORDS.refused) : failed("down", EMAIL_WORDS.down);
  }

  // The email has gone: from here on nothing may say that it did not.
  const sent = { sentTo: to, count: report.count };
  const record = (r: { handInId: string | null; count: number }, unmarked: Emailed["unmarked"] = null) => ({ kind: report.kind, count: report.count, addresses: to.length, marked: r.count, ...(r.handInId ? { handInId: r.handInId } : {}), ...(unmarked ? { unmarked } : {}) });
  try {
    const marked = await run<{ handInId: string | null; count: number }>(
      actor,
      "receipts.use",
      "receipt_report.emailed",
      null,
      async (tx, a) => {
        if (!work.mark) return { handInId: null, count: 0 };
        const result = await work.mark(tx, a);
        // Its rows are locked now, so what is read is what stays.
        const now = "refused" in result ? null : await work.load(tx, a, true);
        if ("refused" in result || !now || "refused" in now || now.print !== report.print) throw new ChangedMeanwhile();
        return result;
      },
      (r) => record(r),
    );
    if (!marked) throw new Error("receipt_report.closed_meanwhile");
    return ok({ ...sent, marked: marked.count, handInId: marked.handInId, unmarked: null });
  } catch (error) {
    const unmarked = error instanceof ChangedMeanwhile ? "changed" : "save";
    if (unmarked === "save") console.error("receipt_report.mark_failed", errorFields(error));
    const none = { handInId: null, count: 0 };
    await run(actor, "receipts.use", "receipt_report.emailed", null, async () => none, () => record(none, unmarked)).catch((e: unknown) => console.error("receipt_report.record_failed", errorFields(e)));
    return ok({ ...sent, marked: 0, handInId: null, unmarked });
  }
}

class ChangedMeanwhile extends Error {}
