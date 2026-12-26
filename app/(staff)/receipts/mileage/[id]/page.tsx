import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card } from "@/components/display/card";
import Link from "@/components/controls/link";
import { actorFromSession } from "@/data/access";
import { getMileageHandIns } from "@/data/access/receipts-report";
import { requireStaffSession } from "@/data/identity/session";
import { shownState } from "@/data/receipts/model";
import { formatCents } from "@/data/receipts/money";
import { tripStateWords } from "@/data/receipts/trip-model";
import { financeInUse } from "@/components/menu/receipts-open";
import { dayWords } from "@/components/receipts/words";
import { dayName, miles } from "../../mileage-format";
import { loadMileage } from "../load";
import { TripForm } from "../trip-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Trip" };

/** One trip: changed or deleted while it is still to hand in or Finance is not in use (story 21.12), otherwise only shown. */
export default async function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await loadMileage();
  const trip = data.trips.find((t) => t.id === id);
  if (!trip) notFound();
  const finance = await financeInUse();
  if (trip.state === "to_hand_in" || !finance) {
    // A report of trips alone has its PDF on Mileage (story 21.11).
    const onMileage = trip.state !== "to_hand_in" && (await getMileageHandIns(actorFromSession(await requireStaffSession()))).some((h) => h.content.trips.some((t) => t.id === id));
    return (
      <>
        {trip.sentBackNote ? <p className="mx-auto mb-3 max-w-[560px] rounded-(--radius) bg-warning-bg px-3 py-2 text-sm font-semibold text-warning-text">Sent back: {trip.sentBackNote}</p> : null}
        <TripForm data={data} trip={trip} pdfHref={onMileage ? "/receipts/mileage" : "/receipts/hand-in"} />
      </>
    );
  }
  const rows = [
    ["Date", `${dayName(trip.date)}, ${trip.date.slice(0, 4)}`],
    ["From", trip.from?.label ?? ""],
    ["To", trip.to?.label ?? ""],
    ["Miles", `${miles(trip.totalMiles)}${trip.roundTrip ? ", round trip" : ""}`],
    ["Amount", trip.cents === null ? "No rate" : formatCents(Math.round(trip.cents))],
    ["What for", trip.purpose],
    ["State", tripStateWords[shownState(trip.state, finance)]],
    ["Handed in", trip.handedInDay ? dayWords(trip.handedInDay) : ""],
  ].filter(([, value]) => value);
  return (
    <section className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <div className="flex items-baseline justify-between gap-3">
        <h1>Trip</h1>
        <Link href="/receipts/mileage" className="inline-flex min-h-11 items-center text-base font-semibold text-accent">
          Back
        </Link>
      </div>
      <Card>
        <dl className="flex flex-col gap-3">
          {rows.map(([name, value]) => (
            <div key={name}>
              <dt className="text-[13px] font-semibold text-text-muted">{name}</dt>
              <dd className="text-base">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <p className="text-sm text-text-muted">This trip has been handed in, so it can’t be changed.</p>
      {trip.state === "handed_in" ? (
        <Link href="/receipts/hand-in" className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-accent">
          Undo or get the PDF
        </Link>
      ) : null}
    </section>
  );
}
