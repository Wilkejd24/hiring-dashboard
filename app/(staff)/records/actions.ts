"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { placeLegalHold, releaseLegalHold } from "@/data/access/records";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

const FAILED = "Couldn't save. Check your connection and try again.";

async function actor() {
  return actorFromSession(await requireStaffSession());
}

/** E06-REQ-07, 10: places a legal hold on a candidate (person) or a role. */
export async function placeLegalHoldAction(input: { scope: string; targetId: string; reason: string }): Promise<ActionResult<{ holdId: string }>> {
  const a = await actor();
  try {
    const result = await placeLegalHold(a, input);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("legal_hold.place_failed", errorFields(error));
    return fail("save_failed", FAILED);
  }
}

/** E06-REQ-09: releases a legal hold; the hold's row stays. */
export async function releaseLegalHoldAction(holdId: string): Promise<ActionResult<{ holdId: string }>> {
  const a = await actor();
  try {
    const result = await releaseLegalHold(a, holdId);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("legal_hold.release_failed", errorFields(error));
    return fail("save_failed", FAILED);
  }
}
