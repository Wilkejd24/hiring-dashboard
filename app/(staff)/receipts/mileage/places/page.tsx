import type { Metadata } from "next";
import Link from "@/components/controls/link";
import { SavedMessage } from "@/components/display/saved-message";
import { loadMileage } from "../load";
import { MyPlaces } from "./my-places";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "My places" };

export default async function MyPlacesPage() {
  const { places } = await loadMileage();
  return (
    <section className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <div className="flex items-baseline justify-between gap-3">
        <h1>My places</h1>
        <Link href="/receipts/mileage" className="inline-flex min-h-11 items-center text-base font-semibold text-accent">
          Back
        </Link>
      </div>
      <MyPlaces home={places.home} area={places.area} />
      <SavedMessage />
    </section>
  );
}
