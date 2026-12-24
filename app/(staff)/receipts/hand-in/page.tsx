import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { actorFromSession } from "@/src/access";
import { getHandInScreen } from "@/src/access/receipts-hand-in";
import { getReportEmails } from "@/src/access/receipts-report";
import { receiptsOpenFor } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { sendsTo } from "@/src/receipts/report-emails";
import { financeInUse, receiptsOpenTo } from "../../receipts-open";
import { CreatePdf } from "./create-pdf";
import { HandIn } from "./hand-in";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Hand in" };

/** Story 21.4: tick and hand in. Without Finance, as the old app did: Create PDF or Email it (story 21.11). */
export default async function HandInPage() {
  const staff = await requireStaffSession();
  if (!receiptsOpenFor(await receiptsOpenTo(), staff)) notFound();
  const actor = actorFromSession(staff);
  const data = await getHandInScreen(actor);
  if (!data) notFound();
  if (await financeInUse()) return <HandIn data={data} />;
  const emails = await getReportEmails(actor);
  return <CreatePdf data={data} sendsTo={emails ? sendsTo(emails) : []} />;
}
