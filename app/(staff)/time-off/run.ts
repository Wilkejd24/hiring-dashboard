import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** How a server action of time off is run: as the signed-in person, with the pages drawn again after a change. */
export async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>, changes = true): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await call(actor);
    if (result.ok && changes) {
      revalidatePath("/");
      revalidatePath("/time-off");
    }
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    console.error("time off action failed", errorFields(error));
    return fail("save_failed", COULD_NOT_SAVE);
  }
}
