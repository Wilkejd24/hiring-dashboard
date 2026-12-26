/** Where a person's reports are emailed: reading it and changing it. */

import { fail, ok, type ActionResult } from "@/data/core/result";
import { parseReportEmails, type ReportEmails } from "@/data/receipts/report-emails";
import { readReportEmails, saveMyReportEmailsTx } from "@/data/receipts/settings";
import type { Actor } from "./index";
import { CLOSED, run } from "./receipts-hand-in";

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
