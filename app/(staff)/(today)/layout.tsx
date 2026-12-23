import { redirect } from "next/navigation";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";

/** Above Today's loading boundary, so someone who may not see Today gets a real 307 and no skeleton. */
export default async function TodayLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaffSession();
  if (!can(staff.appRole, "candidate.view")) redirect("/roles");
  return <>{children}</>;
}
