/** Where the church's receipt and mileage reports are emailed. */

import * as z from "zod";
import { type ActionResult } from "@/data/core/result";
import { getDb } from "@/data/platform/db";
import { parseReportEmails } from "@/data/receipts/report-emails";
import { readChurchReportEmails, saveChurchReportEmailsTx } from "@/data/receipts/settings";
import { type Actor } from "./index";
import { assertReceiptsSetup, attempt, change, parse, SetupRefusal } from "./receipts-setup-change";

/** Story 21.11: where everyone's reports are emailed until they choose their own. */
export async function getChurchReportEmails(actor: Actor | null): Promise<string[]> {
  await assertReceiptsSetup(actor);
  return (await readChurchReportEmails(getDb())) ?? [];
}

/** Empty removes them. Recorded as a count, without the addresses. */
export async function setChurchReportEmails(actor: Actor | null, raw: unknown): Promise<ActionResult<{ count: number }>> {
  return attempt(actor, "receipt_setup.report_emails_set", "receipt_setup", async () => {
    const parsed = parseReportEmails(parse(z.string().max(2000), raw));
    if ("problem" in parsed) throw new SetupRefusal("invalid_input", parsed.problem);
    return change(
      actor,
      "receipt_setup.report_emails_set",
      "receipt_setup",
      async (tx, a) => {
        await saveChurchReportEmailsTx(tx, parsed.list.length ? parsed.list : null, a.userId);
        return { count: parsed.list.length };
      },
      (r) => ({ details: { count: r.count } }),
    );
  });
}
