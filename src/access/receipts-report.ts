import { eq } from "drizzle-orm";
import * as z from "zod";
import { messageEmail } from "@/src/comms/email-body";
import { churchDate } from "@/src/core/church-date";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { getDb, type Tx } from "@/src/platform/db";
import { EmailKeyUsedError, EmailRefusedError, sendToSeveral } from "@/src/platform/email";
import { handInTx, readHandIns, toHandIn, type HandInSummary } from "@/src/receipts/hand-in";
import { handInTotals, many } from "@/src/receipts/hand-in-model";
import { isDate, summarizeTrips } from "@/src/receipts/mileage";
import { mileagePdf, type MileageReport } from "@/src/receipts/mileage-report";
import { formatCents } from "@/src/receipts/money";
import { base64Within, buildPacket, PacketFileError, PacketTooBigError } from "@/src/receipts/packet";
import { datesLabel, inRange, periodLabel, type DayRange } from "@/src/receipts/periods";
import { listRates } from "@/src/receipts/rates";
import { parseReportEmails, sendsTo, type ReportEmails } from "@/src/receipts/report-emails";
import { receiptHandIn, receiptTrip } from "@/src/receipts/schema";
import { takeReportEmail } from "@/src/receipts/search-limit";
import { readReportEmails, saveMyReportEmailsTx } from "@/src/receipts/settings";
import { listTrips, type TripView } from "@/src/receipts/trips";
import type { Actor, UserActor } from "./index";
import { financeInUseTx } from "./receipts-finance";
import { CLOSED, FINANCE_NOW, idList, REFUSED, run, withFiles } from "./receipts-hand-in";

/**
 * Handing in as the old app did (story 21.11), while Finance is not in use: the mileage report, and emailing the
 * receipts or the report to the office. All of it is one's own (`receipts.use`): the owner is the signed-in person.
 *
 * An email is marked handed in only once the email service has taken it, and only what its PDF held. The press makes
 * the key: the service sends once for a key, and the hand-in takes the key as its id, so the same press again finds
 * what it did. Events hold ids, counts and the number of addresses, never an address or what was in the PDF.
 */

export type { ReportEmails };

const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;

/**
 * The largest PDF that is emailed: about 40 photos added since story 21.12, about 20 older ones. A Worker has 128 MB for
 * everything, the portal itself holds about 70 of them, and emailing 8 MB of photos takes about 45. Smaller photos make
 * that room hold more of them, not the file any larger. Measured in tests/measure/report-email-memory.mjs. The email
 * service itself would take 40 MB.
 */
export const EMAIL_PDF_BYTES = 8 * 1024 * 1024;
const EMAIL_TIMEOUT_MS = 30_000;

// --- Where reports go -------------------------------------------------------------

export async function getReportEmails(actor: Actor | null): Promise<ReportEmails | null> {
  return run(actor, "receipts.use", "receipt_person.report_emails_viewed", null, (tx, a) => readReportEmails(tx, a.userId));
}

/** Empty goes back to following the church's. */
export async function setMyReportEmails(actor: Actor | null, raw: unknown): Promise<ActionResult<{ count: number }>> {
  const parsed = typeof raw === "string" && raw.length <= 2000 ? parseReportEmails(raw) : { problem: "That is too long." };
  if ("problem" in parsed) return fail("invalid_input", parsed.problem);
  const done = await run<{ count: number }>(
    actor,
    "receipts.use",
    "receipt_person.report_emails_set",
    null,
    async (tx, a) => {
      await saveMyReportEmailsTx(tx, a.userId, parsed.list.length ? parsed.list : null);
      return { count: parsed.list.length };
    },
    (r) => ({ count: r.count }),
  );
  return done ? ok(done) : fail("not_found", CLOSED);
}

// --- The mileage report -----------------------------------------------------------

const dayField = z.string().refine((d) => d === "" || isDate(d));
const reportSchema = z.object({ from: dayField, to: dayField, tripIds: z.array(z.uuid()).min(1).max(5000), totalCents: z.number().int() });
export type MileageReportRequest = z.infer<typeof reportSchema>;

/** The period's trips, oldest first, if they are still the ones the person saw at the same total. */
async function seenTrips(tx: Tx, ownerId: string, input: MileageReportRequest): Promise<TripView[] | null> {
  const trips = (await listTrips(tx, ownerId, await listRates(tx))).filter((t) => inRange(t.date, input)).reverse();
  const seen = new Set(input.tripIds);
  const same = trips.length === seen.size && trips.every((t) => seen.has(t.id));
  return same && totalOf(trips) === input.totalCents ? trips : null;
}
const totalOf = (trips: TripView[]) => summarizeTrips(trips.map((t) => ({ totalMilesX100: t.totalMiles, rate: t.rate }))).cents;

/** Hands in those not handed in yet that have a rate. Null when there are none. */
async function handInTrips(tx: Tx, ownerId: string, trips: TripView[], emailed?: { id: string }) {
  const open = trips.filter((t) => t.state === "to_hand_in" && t.rate !== null);
  if (!open.length) return { handInId: null, count: 0 };
  return handInTx(tx, ownerId, { receiptIds: [], tripIds: open.map((t) => t.id), totalCents: totalOf(open) }, new Date(), { emailed });
}

export type Marked = { handInId: string | null; marked: number; trips: number };

/** Marks the period's trips before its PDF is made (`getMileageReport` with this hand-in). */
export async function handInMileage(actor: Actor | null, input: unknown): Promise<ActionResult<Marked>> {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", "No trips in this period.");
  const done = await run<ActionResult<Marked>>(
    actor,
    "receipts.use",
    "receipt_hand_in.made",
    null,
    async (tx, a) => {
      if (await financeInUseTx(tx)) return fail("finance", FINANCE_NOW);
      const trips = await seenTrips(tx, a.userId, parsed.data);
      const result = trips && (await handInTrips(tx, a.userId, trips));
      if (!result || "refused" in result) return fail("changed", CHANGED);
      return ok({ handInId: result.handInId, marked: result.count, trips: trips.length });
    },
    (r) => (r.ok ? { count: r.data.marked, ...(r.data.handInId ? { handInId: r.data.handInId } : {}) } : { reason: r.error.code }),
  );
  return done ?? fail("not_found", CLOSED);
}
export const CHANGED = "Something changed since this page loaded. Check it and try again.";

/**
 * A period, or one hand-in's own trips. `made` is the hand-in the period's report was made with, or "none" when
 * everything was handed in already: a trip that came since is left out, so the PDF holds what was marked.
 */
export type MileageSelection = { handInId: string } | (DayRange & { made: string | null });

export async function getMileageReport(actor: Actor | null, selection: MileageSelection): Promise<MileageReport | null> {
  const id = "handInId" in selection ? selection.handInId : selection.made === "none" ? null : selection.made;
  if (id !== null && !isId(id)) return null;
  if (!("handInId" in selection) && ![selection.from, selection.to].every((d) => d === "" || isDate(d))) return null;
  return run<MileageReport>(
    actor,
    "receipts.use",
    "receipt_trip.report_made",
    null,
    async (tx, a) => {
      const [handIn] = id ? await readHandIns(tx, { id, ownerId: a.userId }) : [];
      if (id && !handIn) return null;
      const own = new Set(handIn?.content.trips.map((t) => t.id));
      const all = (await listTrips(tx, a.userId, await listRates(tx))).reverse();
      if ("handInId" in selection) {
        const trips = all.filter((t) => own.has(t.id));
        return trips.length ? { personName: a.name, period: datesLabel(trips.map((t) => t.date)), trips } : null;
      }
      const at = new Map((await tx.select({ id: receiptTrip.id, at: receiptTrip.handedInAt }).from(receiptTrip).where(eq(receiptTrip.ownerId, a.userId))).map((t) => [t.id, t.at]));
      const since = (t: TripView) => (t.state === "to_hand_in" ? t.rate !== null : handIn !== undefined && !own.has(t.id) && (at.get(t.id) ?? 0) > handIn.handedInAt);
      const trips = all.filter((t) => inRange(t.date, selection) && !(selection.made && since(t)));
      return trips.length ? { personName: a.name, period: periodLabel(selection), trips } : null;
    },
    (r) => ({ count: r.trips.length }),
  );
}

/** One's own hand-ins that hold only trips, newest first: the Mileage page lists them, and Hand in the rest. */
export async function getMileageHandIns(actor: Actor | null): Promise<HandInSummary[]> {
  return (await run(actor, "receipts.use", "receipt_hand_in.mileage_listed", null, async (tx, a) => (await readHandIns(tx, { ownerId: a.userId, state: "open" })).filter((h) => !h.content.receipts.length))) ?? [];
}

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

type Report = {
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

async function emailReport(actor: Actor | null, key: string, work: EmailWork): Promise<ActionResult<Emailed>> {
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

const who = (actor: UserActor) => (actor.name || actor.email).replace(/\s+/g, " ").trim();

const emailReceiptsSchema = z.object({
  key: z.uuid(),
  receiptIds: idList.min(1),
  totalCents: z.number().int(),
  summary: z.boolean(),
  order: z.enum(["date", "account"]),
  mark: z.boolean(),
});
export type EmailReceiptsRequest = z.infer<typeof emailReceiptsSchema>;

/** Emails the PDF of these receipts, then hands them in. */
export async function emailReceipts(actor: Actor | null, input: unknown): Promise<ActionResult<Emailed>> {
  const parsed = emailReceiptsSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", "Tick at least one thing to hand in.");
  const { key, summary, order, mark, totalCents } = parsed.data;
  const ids = new Set(parsed.data.receiptIds);
  const at = new Date();

  return emailReport(actor, key, {
    count: ids.size,
    load: async (tx, a, after) => {
      const held = async () => (await readHandIns(tx, { ownerId: a.userId, state: "open" })).flatMap((h) => h.content.receipts).filter((r) => ids.has(r.id));
      const found = after ? await held() : (await toHandIn(tx, a.userId)).receipts.filter((r) => ids.has(r.id));
      if (found.length !== ids.size) return { refused: (after ? 0 : (await held()).length) ? REFUSED.handed! : REFUSED.gone! };
      const receipts = await withFiles(tx, found);
      if (receipts.some((r) => r.problem === "check")) return { refused: REFUSED.not_ready! };
      const total = handInTotals(receipts, []).totalCents;
      if (total !== totalCents) return { refused: CHANGED };
      const n = receipts.length;
      const name = who(a);
      return {
        kind: "receipts",
        count: n,
        subject: `Expense report from ${name}: ${many(n, "expense")}, ${formatCents(total)}`,
        text: `${name} sent an expense report with ${many(n, "receipt")} totaling ${formatCents(total)} (${datesLabel(receipts.flatMap((r) => (r.date ? [r.date] : [])))}).\n\nThe receipts are in the attached PDF. Reply to this email to reach ${name}.`,
        filename: `receipts-${churchDate(at)}.pdf`,
        print: JSON.stringify(receipts.map((r) => [r.id, r.vendor, r.date, r.cents, r.paidBy, r.purpose, r.accounts, r.files]).sort()),
        pdf: async () => base64Within(await buildPacket({ personName: a.name, receipts, trips: [], summary, order, generatedAt: at, mostBytes: EMAIL_PDF_BYTES, asBefore: true }), EMAIL_PDF_BYTES),
      };
    },
    mark: mark
      ? (tx, a) => handInTx(tx, a.userId, { receiptIds: [...ids], tripIds: [], totalCents }, new Date(), { emailed: { id: key }, noAccount: true })
      : null,
  });
}

const emailMileageSchema = reportSchema.extend({ key: z.uuid() });

/** Emails the period's mileage report, then hands in its trips. */
export async function emailMileage(actor: Actor | null, input: unknown): Promise<ActionResult<Emailed>> {
  const parsed = emailMileageSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", "No trips in this period.");
  const { key, ...period } = parsed.data;
  const at = new Date();
  return emailReport(actor, key, {
    count: new Set(period.tripIds).size,
    load: async (tx, a) => {
      const trips = await seenTrips(tx, a.userId, period);
      if (!trips) return { refused: CHANGED };
      const name = who(a);
      const label = periodLabel(period);
      return {
        kind: "mileage",
        count: trips.length,
        subject: `Mileage report from ${name}: ${label}`,
        text: `${name} sent a mileage report for ${label} (${many(trips.length, "trip")}). The trips, miles and reimbursement are in the attached PDF.\n\nReply to this email to reach ${name}.`,
        filename: `mileage-report-${churchDate(at)}.pdf`,
        print: JSON.stringify(trips.map((t) => [t.id, t.date, t.miles, t.roundTrip, t.purpose, t.from, t.to, t.rate])),
        pdf: async () => {
          const bytes = await mileagePdf({ personName: a.name, period: label, trips, generatedAt: at });
          return bytes.byteLength > EMAIL_PDF_BYTES ? null : [Buffer.from(bytes).toString("base64")];
        },
      };
    },
    mark: async (tx, a) => {
      const trips = await seenTrips(tx, a.userId, period);
      return trips ? handInTrips(tx, a.userId, trips, { id: key }) : { refused: "changed" };
    },
  });
}
