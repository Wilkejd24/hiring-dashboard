import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getMileageSetup, type MileageSetup } from "@/data/access/receipts-setup";
import { churchDate } from "@/data/core/church-date";
import { requireStaffSession } from "@/data/identity/session";
import { rateForDate, rateReminder } from "@/data/receipts/mileage";
import { financeInUse } from "@/components/menu/receipts-open";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { SettingHeading } from "../../setting-heading";
import { Rates } from "../rates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Mileage rate · Settings" };

/** Story 21.1: the mileage rates and the check that they are still the IRS rate. `receipts.set_up` only. */
export default async function MileageRatePage() {
  const actor = actorFromSession(await requireStaffSession());
  let data: MileageSetup;
  try {
    data = await getMileageSetup(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  const today = churchDate(new Date());
  return (
    <section className="flex flex-col gap-4">
      <SettingHeading name="Mileage rate">{(await financeInUse()) ? "What a mile driven for the church is paid back at." : "What a mile driven for the church is worth."}</SettingHeading>
      <Rates
        rates={data.rates}
        currentId={rateForDate(data.rates, today)?.id ?? null}
        checkedOn={data.rateCheckedOn}
        months={data.rateCheckMonths}
        due={rateReminder(data.rateCheckedOn, data.rates.length > 0, today, data.rateCheckMonths).due}
      />
      <SavedMessage />
    </section>
  );
}
