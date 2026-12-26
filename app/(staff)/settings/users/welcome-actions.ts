"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import type { WelcomeResult } from "@/data/access/welcome";
import { requireStaffSession } from "@/data/identity/session";
import { sendWelcomeTo } from "./welcome";

/** Story 19.24: send, or send again, from a person's page. */
export async function sendWelcomeAction(_previous: WelcomeResult | null, formData: FormData): Promise<WelcomeResult> {
  const actor = actorFromSession(await requireStaffSession());
  const id = formData.get("id");
  const result = await sendWelcomeTo(actor, typeof id === "string" ? id : "");
  if (result === "sent") {
    revalidatePath(`/settings/users/${id}`);
    revalidatePath("/settings/access-log");
  }
  return result;
}
