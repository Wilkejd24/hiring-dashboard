import { notFound } from "next/navigation";
import { actorFromSession } from "@/data/access";
import { getMileage, type Mileage } from "@/data/access/receipts-mileage";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";

/** What a mileage page shows. Closed to this person, it is a page that does not exist. */
export async function loadMileage(): Promise<Mileage> {
  const staff = await requireStaffSession();
  if (!can(staff, "receipts.use")) notFound();
  return (await getMileage(actorFromSession(staff))) ?? notFound();
}
