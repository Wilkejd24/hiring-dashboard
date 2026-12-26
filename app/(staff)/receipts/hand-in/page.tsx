import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { actorFromSession } from "@/data/access";
import { getHandInScreen } from "@/data/access/receipts-hand-in";
import { getReportEmails } from "@/data/access/receipts-report";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";
import { sendsTo } from "@/data/receipts/report-emails";
import { financeInUse } from "@/components/menu/receipts-open";
import { CreatePdf } from "./create-pdf";
import { HandIn } from "./hand-in";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Hand in" };

/** Story 21.4: tick and hand in. Without Finance, as the old app did: Create PDF or Email it (story 21.11). */
export default async function HandInPage() {
  const staff = await requireStaffSession();
  if (!can(staff, "receipts.use")) notFound();
  const actor = actorFromSession(staff);
  const data = await getHandInScreen(actor);
  if (!data) notFound();
  if (await financeInUse()) return <HandIn data={data} />;
  const emails = await getReportEmails(actor);
  return <CreatePdf data={data} sendsTo={emails ? sendsTo(emails) : []} />;
}
