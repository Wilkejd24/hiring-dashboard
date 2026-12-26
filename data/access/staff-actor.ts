// Who is asking: the signed-in staff member, as the access functions take them.

import { actorFromSession } from "@/data/access";
import { requireStaffSession } from "@/data/identity/session";

export async function actor() {
  return actorFromSession(await requireStaffSession());
}
