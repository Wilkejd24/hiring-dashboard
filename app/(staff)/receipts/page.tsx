import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmptyState } from "@/app/ui/empty-state";
import { Receipt } from "@/app/ui/icons";
import { receiptsOpenFor } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { receiptsOpenTo } from "../receipts-open";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Receipts" };

/**
 * The receipt module's first page (story 21.1). Closed to this person, it is a page that does not exist. Adding and
 * checking receipts comes with story 21.2.
 */
export default async function ReceiptsPage() {
  const staff = await requireStaffSession();
  if (!receiptsOpenFor(await receiptsOpenTo(), staff)) notFound();
  return (
    <section className="flex flex-col gap-4">
      <h1>Receipts</h1>
      <EmptyState icon={<Receipt size={24} />} title="Not ready yet" hint="Adding receipts and trips is coming. Keep using the receipt app for now." />
    </section>
  );
}
