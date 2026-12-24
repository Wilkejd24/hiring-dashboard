import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/app/ui/link";
import { actorFromSession } from "@/src/access";
import { getReportEmails } from "@/src/access/receipts-report";
import { receiptsOpenFor } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { emailsWords } from "@/src/receipts/report-emails";
import { SavedMessage } from "../../roles/ui";
import { financeInUse, receiptsOpenTo } from "../../receipts-open";
import { setMyReportEmailsAction } from "../hand-in/actions";
import { ReportEmailsForm } from "./form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Send reports to" };

/** Story 21.11: one's own addresses for "Email it". Without any, the church's are used, as they are at the time. */
export default async function SendToPage({ searchParams }: { searchParams: Promise<{ back?: string }> }) {
  const staff = await requireStaffSession();
  if (!receiptsOpenFor(await receiptsOpenTo(), staff) || (await financeInUse())) notFound();
  const emails = await getReportEmails(actorFromSession(staff));
  if (!emails) notFound();
  const back = (await searchParams).back === "mileage" ? "/receipts/mileage" : "/receipts/hand-in";
  return (
    <section className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <div className="flex items-baseline justify-between gap-3">
        <h1>Send reports to</h1>
        <Link href={back} className="inline-flex min-h-11 items-center text-base font-semibold text-accent">
          Back
        </Link>
      </div>
      {emails.church ? (
        <p className="text-base">{emails.own ? `The church’s address is ${emailsWords(emails.church)}. Clear yours to use it again.` : `Yours go to the church’s address, ${emailsWords(emails.church)}. Add an address here to send them somewhere else.`}</p>
      ) : null}
      <ReportEmailsForm key={emails.own?.join()} emails={emails.own ?? []} hint="Where “Email it” sends your receipts and mileage reports. You get a copy. Separate several with commas." save={setMyReportEmailsAction} />
      <SavedMessage />
    </section>
  );
}
