import { notFound } from "next/navigation";
import { actorFromSession } from "@/data/access";
import { getOffboarding } from "@/data/access/offboarding";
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
  return <OffboardingView view={view} viewerId={staff.userId} />;
}
