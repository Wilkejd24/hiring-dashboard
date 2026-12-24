import { notFound } from "next/navigation";
import { actorFromSession } from "@/src/access";
import { getMileage, type Mileage } from "@/src/access/receipts-mileage";
import { receiptsOpenFor } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { receiptsOpenTo } from "../../receipts-open";

/** What a mileage page shows. Closed to this person, it is a page that does not exist. */
export async function loadMileage(): Promise<Mileage> {
  const staff = await requireStaffSession();
  if (!receiptsOpenFor(await receiptsOpenTo(), staff)) notFound();
  return (await getMileage(actorFromSession(staff))) ?? notFound();
}
