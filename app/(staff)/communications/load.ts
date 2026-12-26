import { actorFromSession, isAccessRefused, type UserActor } from "@/data/access";
import { requireStaffSession } from "@/data/identity/session";

export const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Runs a read for the signed-in person; null when it is refused (closed module or no access). */
export async function load<T>(read: (actor: UserActor) => Promise<T>): Promise<{ data: T } | null> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    return { data: await read(actor) };
  } catch (error) {
    if (isAccessRefused(error)) return null;
    throw error;
  }
}
