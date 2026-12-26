import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { actorFromSession } from "@/data/access";
import { getReceiptView } from "@/data/access/receipts-add";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";
import { financeInUse } from "@/components/menu/receipts-open";
import { CheckReceipt } from "./check-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Check receipt" };

/** One's own receipt: its pictures and what was read, to check and save (story 21.2). */
export default async function CheckReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaffSession();
  if (!can(staff, "receipts.use")) notFound();
  const { id } = await params;
  const view = await getReceiptView(actorFromSession(staff), id);
  if (!view) notFound();
  return <CheckReceipt key={view.id} view={view} userId={staff.userId} financeInUse={await financeInUse()} />;
}
