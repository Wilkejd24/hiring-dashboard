import { notFound } from "next/navigation";
import { actorFromSession } from "@/src/access";
import { can, receiptsOpenFor } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { receiptsOpenTo } from "../../receipts-open";

/** Who is asking. Without finance access, or with the module closed to them, a finance page does not exist. */
export async function financeActor() {
  const staff = await requireStaffSession();
  if (!receiptsOpenFor(await receiptsOpenTo(), staff) || !can(staff, "receipts.finance")) notFound();
  return actorFromSession(staff);
}
