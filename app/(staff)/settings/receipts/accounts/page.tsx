import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getReceiptAccounts, type ReceiptAccounts } from "@/data/access/receipts-setup";
import { churchDate } from "@/data/core/church-date";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { SettingHeading } from "../../setting-heading";
import { Accounts } from "../accounts";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Accounts · Settings" };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Story 21.1: the chart of accounts. `receipts.set_up` only. */
export default async function ReceiptAccountsPage({ searchParams }: { searchParams: Promise<{ year?: string | string[] }> }) {
  const params = await searchParams;
  const actor = actorFromSession(await requireStaffSession());
  let data: ReceiptAccounts;
  try {
    data = await getReceiptAccounts(actor, Number(one(params.year)) || undefined);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <SettingHeading name="Accounts">The budget list receipts go under.</SettingHeading>
      <Accounts key={data.year ?? "none"} years={data.years} year={data.year} accounts={data.accounts} thisYear={Number(churchDate(new Date()).slice(0, 4))} />
      <SavedMessage />
    </section>
  );
}
