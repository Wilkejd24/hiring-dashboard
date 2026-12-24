import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Camera, Car } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { actorFromSession } from "@/src/access";
import { listReceiptRows } from "@/src/access/receipts-add";
import { receiptsOpenFor } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { button } from "@/app/ui/styles";
import { receiptsOpenTo } from "../../receipts-open";
import { AddReceipt } from "../add-receipt";
import { receiptPages } from "../menu";
import { WaitingUploads } from "../waiting-uploads";
import { ReceiptList } from "./receipt-list";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "My receipts" };

/** The receipt module's first page (story 21.2). Closed to this person, it is a page that does not exist. */
export default async function ReceiptsPage() {
  const staff = await requireStaffSession();
  if (!receiptsOpenFor(await receiptsOpenTo(), staff)) notFound();
  const rows = await listReceiptRows(actorFromSession(staff));
  if (!rows) notFound();
  const mileage = receiptPages.find((p) => p.key === "mileage");
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>
          <span className="min-[760px]:hidden">Receipts</span>
          <span className="max-[759px]:hidden">My receipts</span>
        </h1>
        <div className="flex gap-2 max-[759px]:w-full">
          {mileage ? (
            <Link href={mileage.href} className={`${button({ variant: "secondary" })} max-[759px]:order-2 max-[759px]:min-h-14 max-[759px]:flex-1`}>
              <Car size={18} />
              <span className="min-[760px]:hidden">Trip</span>
              <span className="max-[759px]:hidden">Log a trip</span>
            </Link>
          ) : null}
          <AddReceipt
            userId={staff.userId}
            className={`${button({ variant: "primary" })} max-[759px]:min-h-14 max-[759px]:flex-1 max-[759px]:text-base`}
            label={
              <>
                <Camera size={18} />
                <span className="min-[760px]:hidden">Receipt</span>
                <span className="max-[759px]:hidden">Add a receipt</span>
              </>
            }
          />
        </div>
      </div>
      <WaitingUploads userId={staff.userId} />
      <ReceiptList rows={rows} />
    </section>
  );
}
