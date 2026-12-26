import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getChurchReportEmails } from "@/data/access/receipts-setup";
import { requireStaffSession } from "@/data/identity/session";
import { ReportEmailsForm } from "@/components/receipts/send-to-form";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { SettingHeading } from "../../setting-heading";
import { setChurchReportEmailsAction } from "../actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Send reports to · Settings" };

/** Story 21.11: where everyone's reports are emailed until they choose their own. `receipts.set_up` only. */
export default async function ChurchReportsPage() {
  const actor = actorFromSession(await requireStaffSession());
  let emails: string[];
  try {
    emails = await getChurchReportEmails(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <SettingHeading name="Send reports to" />
      <ReportEmailsForm emails={emails} hint="Where “Email it” sends everyone’s receipts and mileage reports. Each person gets a copy of their own, and can choose other addresses for themselves. Separate several with commas." save={setChurchReportEmailsAction} />
      <SavedMessage />
    </section>
  );
}
