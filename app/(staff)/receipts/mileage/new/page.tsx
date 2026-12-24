import type { Metadata } from "next";
import { loadMileage } from "../load";
import { TripForm } from "../trip-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Log a trip" };

export default async function NewTripPage() {
  return <TripForm data={await loadMileage()} />;
}
