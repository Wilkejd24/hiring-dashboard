import { actorFromSession } from "@/data/access";
import { readProgress } from "@/data/access/getting-started";
import { requireStaffSession } from "@/data/identity/session";
import { modulesFor } from "@/components/menu/modules";
import { financeInUse } from "@/components/menu/receipts-open";
import { stepsFor } from "./steps";

/** The signed-in person, the steps they have and how far they are. */
export async function loadGettingStarted() {
  const staff = await requireStaffSession();
  const [finance, progress] = await Promise.all([financeInUse(), readProgress(actorFromSession(staff))]);
  return { steps: stepsFor(modulesFor(staff), finance), progress, financeInUse: finance };
}
