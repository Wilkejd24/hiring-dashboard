"use client";

import { Car, Plus } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { button } from "@/components/controls/styles";
import { AddReceipt, type AddPractice } from "@/components/receipts/add-receipt";

/** The title of My receipts with its buttons. On a phone the + in the bottom bar does what they do. */
export function ListHeader({ userId, trip, practice }: { userId: string; trip?: string; practice?: AddPractice }) {
  const tripClass = `${button({ variant: "secondary" })} max-[759px]:hidden`;
  const tripLabel = (
    <>
      <Car size={18} />
      Log a trip
    </>
  );
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1>
        <span className="min-[760px]:hidden">Receipts</span>
        <span className="max-[759px]:hidden">My receipts</span>
      </h1>
      <div className="flex gap-2">
        {practice ? (
          <button type="button" className={tripClass} data-guide="log-trip" disabled={!practice.onTrip} onClick={practice.onTrip}>
            {tripLabel}
          </button>
        ) : trip ? (
          <Link href={trip} className={tripClass}>
            {tripLabel}
          </Link>
        ) : null}
        <div className="max-[759px]:hidden">
          <AddReceipt
            userId={userId}
            trip={trip}
            practice={practice}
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
  );
}
