import { actorFromSession } from "@/src/access";
import { readProgress } from "@/src/access/getting-started";
import { requireStaffSession } from "@/src/identity/session";
import { modulesFor } from "../modules";
import { financeInUse } from "../receipts-open";
import { stepsFor } from "./steps";

/** The signed-in person, the steps they have and how far they are. */
export async function loadGettingStarted() {
  const staff = await requireStaffSession();
  const [finance, progress] = await Promise.all([financeInUse(), readProgress(actorFromSession(staff))]);
  return { steps: stepsFor(modulesFor(staff), finance), progress, financeInUse: finance };
}
