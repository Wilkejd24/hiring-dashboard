import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { actorFromSession } from "@/src/access";
import { getHandInScreen } from "@/src/access/receipts-hand-in";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { financeInUse } from "../../receipts-open";
import { HandIn } from "./hand-in";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Hand in" };

/** Story 21.4: tick and hand in, laid out as the old app's Hand in screen. */
export default async function HandInPage() {
  const staff = await requireStaffSession();
  if (!can(staff, "receipts.use")) notFound();
  const data = await getHandInScreen(actorFromSession(staff));
  if (!data) notFound();
  return <HandIn data={data} financeInUse={await financeInUse()} />;
}
