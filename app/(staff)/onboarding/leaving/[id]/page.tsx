import { notFound } from "next/navigation";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getLeftReceipts } from "@/data/access/leaving";
import { getOffboarding } from "@/data/access/offboarding";
import { NotHandedIn } from "@/components/receipts/leaving";
import { financeInUse } from "@/components/menu/receipts-open";
import { errorFields } from "@/data/core/log";
import type { StaffSession } from "@/data/identity/session";
import { requireStaffSession } from "@/data/identity/session";
import { OffboardingView } from "./offboarding-view";

export const dynamic = "force-dynamic";

/**
 * Story 26.4: one person's offboarding. For Portal admins and whoever runs it; anyone else, the person leaving
 * included, gets what an address that was never used gets.
 */
export default async function OffboardingPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaffSession();
  const view = await getOffboarding(actorFromSession(staff), (await params).id);
  if (!view) notFound();
  // Story 26.7: once they can't sign in, their receipts can be handed in for them, by the leaving step's own rules.
  const waiting = view.receipts.receipts + view.receipts.trips;
  const panel = !view.person.active && view.mayManageAccess && waiting > 0 ? await handInPanel(staff, view.person.id) : null;
  return <OffboardingView view={view} viewerId={staff.userId} receiptsPanel={panel} />;
}

/** Read apart from the page: without it the rest, turning access off included, still draws. */
async function handInPanel(staff: StaffSession, userId: string) {
  try {
    const left = await getLeftReceipts(actorFromSession(staff), userId);
    return left ? <NotHandedIn userId={userId} left={left} financeInUse={await financeInUse()} /> : null;
  } catch (error) {
    if (!isAccessRefused(error)) console.error("leaving receipts failed", errorFields(error));
    return <p className="m-0 text-sm">Couldn’t load their receipts. Reload the page.</p>;
  }
}
