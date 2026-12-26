import { notFound } from "next/navigation";
import { actorFromSession } from "@/data/access";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";

/** Who is asking. Without finance access, or with the module closed to them, a finance page does not exist. */
export async function financeActor() {
  const staff = await requireStaffSession();
  if (!can(staff, "receipts.use") || !can(staff, "receipts.finance")) notFound();
  return actorFromSession(staff);
}
