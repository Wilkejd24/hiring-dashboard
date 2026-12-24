import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { actorFromSession } from "@/src/access";
import { getReceiptView } from "@/src/access/receipts-add";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { financeInUse } from "../../../../receipts-open";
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
