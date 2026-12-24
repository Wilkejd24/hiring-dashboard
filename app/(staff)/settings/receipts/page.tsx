import type { Metadata } from "next";
import Link from "@/app/ui/link";
import { SegmentedControl } from "@/app/ui/segmented-control";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { getReceiptsSetup, type ReceiptsSetup } from "@/src/access/receipts-setup";
import { churchDate } from "@/src/core/church-date";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { rateForDate, rateReminder } from "@/src/receipts/mileage";
import { Refused } from "../../refused";
import { SavedMessage, textButton } from "../../roles/ui";
import { Accounts } from "./accounts";
import { ChurchPlace } from "./church-place";
import { OpenTo } from "./open-to";
import { Rates } from "./rates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Receipts · Settings" };

const SECTIONS = [
  { key: "accounts", label: "Accounts" },
  { key: "mileage", label: "Mileage rate" },
  { key: "church", label: "Church" },
  { key: "open", label: "Open to" },
] as const;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Story 21.1: the chart of accounts, mileage rates and who the module is open to. `receipts.set_up` only. */
export default async function ReceiptSettingsPage({ searchParams }: { searchParams: Promise<{ section?: string | string[]; year?: string | string[] }> }) {
  const params = await searchParams;
  const session = await requireStaffSession();
  const actor = actorFromSession(session);
  let data: ReceiptsSetup;
  try {
    data = await getReceiptsSetup(actor, Number(one(params.year)) || undefined);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  const section = SECTIONS.find((s) => s.key === one(params.section))?.key ?? "accounts";
  const today = churchDate(new Date());
  const current = rateForDate(data.rates, today);
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h1>Receipts</h1>
        <p className="max-w-[60ch] text-base">The chart of accounts, the mileage rate, the church’s address, and who can use receipts and mileage.</p>
      </div>
      <div>
        <SegmentedControl label="Receipt settings" selected={section} segments={SECTIONS.map((s) => ({ ...s, href: `/settings/receipts?section=${s.key}` }))} />
      </div>
      {section === "accounts" ? <Accounts key={data.year ?? "none"} years={data.years} year={data.year} accounts={data.accounts} thisYear={Number(today.slice(0, 4))} /> : null}
      {section === "mileage" ? (
        <Rates
          rates={data.rates}
          currentId={current?.id ?? null}
          checkedOn={data.rateCheckedOn}
          months={data.rateCheckMonths}
          due={rateReminder(data.rateCheckedOn, data.rates.length > 0, today, data.rateCheckMonths).due}
        />
      ) : null}
      {section === "church" ? <ChurchPlace church={data.church} /> : null}
      {section === "open" ? <OpenTo openTo={data.openTo} /> : null}
      {can(session, "receipts.move") ? (
        <Link href="/settings/receipts/move" className={`${textButton} -ml-3 self-start`}>
          Move from the old app
        </Link>
      ) : null}
      <SavedMessage />
    </section>
  );
}
