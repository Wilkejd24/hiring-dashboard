import type { Metadata } from "next";
import { MapPin, Plus } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { button } from "@/components/controls/styles";
import { actorFromSession } from "@/data/access";
import { getMileageHandIns, getReportEmails } from "@/data/access/receipts-report";
import { requireStaffSession } from "@/data/identity/session";
import { sendsTo } from "@/data/receipts/report-emails";
import { SavedMessage } from "@/components/display/saved-message";
import { financeInUse } from "@/components/menu/receipts-open";
import { AddReceipt } from "@/components/receipts/add-receipt";
import { HandInBar } from "../hand-in-bar";
import { loadMileage } from "./load";
import { TripList } from "./trip-list";
import { UsualTrips } from "./usual-trips";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Mileage" };

/** Story 21.3, laid out as the old app's Mileage screen, with usual trips one tap away. */
export default async function MileagePage({ searchParams }: { searchParams: Promise<{ report?: string }> }) {
  const data = await loadMileage();
  const staff = await requireStaffSession();
  const together = await financeInUse();
  const actor = actorFromSession(staff);
  // Story 21.11: without Finance, trips are handed in here, with their report.
  const [emails, handIns] = together ? [null, []] : await Promise.all([getReportEmails(actor), getMileageHandIns(actor)]);
  const report = together ? null : { sendsTo: emails ? sendsTo(emails) : [], handIns, open: (await searchParams).report === "1" };
  return (
    <section className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Mileage</h1>
        <div className="flex gap-2">
          <Link href="/receipts/mileage/new" className={`${button({ variant: "secondary" })} max-[759px]:hidden`}>
            Log a trip
          </Link>
          {/* On a phone the + in the bottom bar does this. */}
          <div className="max-[759px]:hidden">
            <AddReceipt
              userId={staff.userId}
              trip="/receipts/mileage/new"
              className={button({ variant: "primary" })}
              label={
                <>
                  <Plus size={16} />
                  Add a receipt
                </>
              }
            />
          </div>
        </div>
      </div>
      {data.rates.length === 0 ? (
        <p className="rounded-(--radius) bg-warning-bg px-3 py-2 text-sm font-semibold text-warning-text">No mileage rate yet. Trips save; dollars show once it’s set.</p>
      ) : null}
      <TripList
        trips={data.trips}
        today={data.today}
        financeInUse={together}
        report={report}
        below={
          <Link href="/receipts/mileage/places" className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold text-accent">
            <MapPin size={16} />
            My places
          </Link>
        }
      >
        {data.usual.length > 0 ? <UsualTrips usual={data.usual} /> : null}
      </TripList>
      {together ? <HandInBar /> : null}
      <SavedMessage />
    </section>
  );
}
