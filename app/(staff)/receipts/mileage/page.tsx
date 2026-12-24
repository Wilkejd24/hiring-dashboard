import type { Metadata } from "next";
import { Card } from "@/app/ui/card";
import { EmptyState } from "@/app/ui/empty-state";
import { MapPin } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import { SavedMessage } from "../../roles/ui";
import { loadMileage } from "./load";
import { TripList } from "./trip-list";
import { UsualTrips } from "./usual-trips";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Mileage" };

/** Story 21.3: the person's trips, with usual trips one tap away. */
export default async function MileagePage() {
  const data = await loadMileage();
  return (
    <section className="mx-auto flex w-full max-w-[760px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Mileage</h1>
        <Link href="/receipts/mileage/new" className={`${button({ variant: "primary" })} min-h-12 px-5 text-base max-[759px]:w-full`}>
          Log a trip
        </Link>
      </div>
      {data.usual.length > 0 ? <UsualTrips usual={data.usual} /> : null}
      {data.trips.length === 0 ? (
        <Card>
          <EmptyState icon={<MapPin size={24} />} title="Log your first trip" hint="It’ll show up here." />
        </Card>
      ) : (
        <TripList trips={data.trips} />
      )}
      <Link href="/receipts/mileage/places" className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold text-accent">
        <MapPin size={16} />
        My places
      </Link>
      <SavedMessage />
    </section>
  );
}
