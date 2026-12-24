import { listWaitingRequests } from "@/src/access/communication-requests";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { load } from "./load";
import { WaitingList } from "./waiting-list";

/**
 * Story 22.3: requests waiting for an answer. It stands alone: put `<RequestsWaiting />` on any staff page. It shows
 * nothing to someone without manage access, while the module is closed to them, or when nothing waits. The page it is
 * on mounts `SavedMessage`.
 */
export async function RequestsWaiting() {
  if (!can(await requireStaffSession(), "communications.manage")) return null;
  const found = await load((actor) => listWaitingRequests(actor));
  if (!found) return null;
  return <WaitingList today={found.data.today} requests={found.data.requests} />;
}
