"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { fillLeftReceipt, handInFor, type FillInput } from "@/src/access/leaving";
import { fail, type ActionResult } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";

/** Story 19.9: what can be done for someone who has been deactivated. The access layer checks who, and for whom. */

async function answer<T>(userId: string, work: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    const result = await work();
    if (result.ok) {
      revalidatePath(`/settings/users/${userId}`);
      // Finance's list, and the person's page under it.
      revalidatePath("/receipts/finance", "layout");
    }
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    throw error;
  }
}

export async function handInForAction(userId: string, seen: { count: number; totalCents: number }) {
  const actor = actorFromSession(await requireStaffSession());
  return answer(userId, () => handInFor(actor, userId, seen));
}

export async function fillLeftReceiptAction(userId: string, receiptId: string, input: FillInput) {
  const actor = actorFromSession(await requireStaffSession());
  return answer(userId, () => fillLeftReceipt(actor, userId, receiptId, input));
}
