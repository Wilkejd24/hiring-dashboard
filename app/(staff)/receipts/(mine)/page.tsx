import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Car, Plus } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import { actorFromSession } from "@/src/access";
import { listReceiptRows } from "@/src/access/receipts-add";
import { receiptsOpenFor } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { receiptsOpenTo } from "../../receipts-open";
import { AddReceipt } from "../add-receipt";
import { HandInBar } from "../hand-in-bar";
import { receiptPages } from "../menu";
import { ReceiptList } from "./receipt-list";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "My receipts" };

/** The receipt module's first page (story 21.2), laid out as the old app's Expenses. Closed to this person, it is a page that does not exist. */
export default async function ReceiptsPage() {
  const staff = await requireStaffSession();
  if (!receiptsOpenFor(await receiptsOpenTo(), staff)) notFound();
  const rows = await listReceiptRows(actorFromSession(staff));
  if (!rows) notFound();
  const mileage = receiptPages.find((p) => p.key === "mileage");
  return (
    <section className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>
          <span className="min-[760px]:hidden">Receipts</span>
          <span className="max-[759px]:hidden">My receipts</span>
        </h1>
        <div className="flex gap-2">
          {mileage ? (
            <Link href="/receipts/mileage/new" className={`${button({ variant: "secondary" })} max-[759px]:hidden`}>
              <Car size={18} />
              Log a trip
            </Link>
          ) : null}
          {/* On a phone the + in the bottom bar does this. */}
          <div className="max-[759px]:hidden">
            <AddReceipt
              userId={staff.userId}
              trip={mileage ? "/receipts/mileage/new" : undefined}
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
      <ReceiptList rows={rows} userId={staff.userId} />
      <HandInBar />
    </section>
  );
}
