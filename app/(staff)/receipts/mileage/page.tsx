import type { Metadata } from "next";
import { MapPin, Plus } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import { requireStaffSession } from "@/src/identity/session";
import { SavedMessage } from "../../roles/ui";
import { AddReceipt } from "../add-receipt";
import { HandInBar } from "../hand-in-bar";
import { quickAddClass } from "../quick-add";
import { loadMileage } from "./load";
import { TripList } from "./trip-list";
import { UsualTrips } from "./usual-trips";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Mileage" };

/** Story 21.3, laid out as the old app's Mileage screen, with usual trips one tap away. */
export default async function MileagePage() {
  const data = await loadMileage();
  const staff = await requireStaffSession();
  return (
    <section className="mx-auto flex w-full max-w-[680px] flex-col gap-4 max-[759px]:pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Mileage</h1>
        <div className="flex gap-2">
          <Link href="/receipts/mileage/new" className={`${button({ variant: "secondary" })} max-[759px]:hidden`}>
            Log a trip
          </Link>
          <AddReceipt
            userId={staff.userId}
            trip="/receipts/mileage/new"
            ariaLabel="Add a receipt or trip"
            className={`${button({ variant: "primary" })} ${quickAddClass}`}
            label={
              <>
                <Plus size={26} className="min-[760px]:hidden" />
                <span className="max-[759px]:hidden">Add a receipt</span>
              </>
            }
          />
        </div>
      </div>
      {data.rates.length === 0 ? (
        <p className="rounded-(--radius) bg-warning-bg px-3 py-2 text-sm font-semibold text-warning-text">No mileage rate yet. Trips save; dollars show once it’s set.</p>
      ) : null}
      <TripList trips={data.trips} today={data.today}>
        {data.usual.length > 0 ? <UsualTrips usual={data.usual} /> : null}
      </TripList>
      <Link href="/receipts/mileage/places" className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold text-accent">
        <MapPin size={16} />
        My places
      </Link>
      <HandInBar />
      <SavedMessage />
    </section>
  );
}
