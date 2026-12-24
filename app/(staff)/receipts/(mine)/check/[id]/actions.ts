"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { deleteReceipt, putBackReceipt, readReceiptAgain, saveReceipt, setReceiptPaidBy, type SaveReceiptInput } from "@/src/access/receipts-add";
import type { PaidBy } from "@/src/receipts/model";
import { errorFields } from "@/src/core/log";
import { fail, type ActionResult } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";

/** Saving, deleting, putting back and reading again one's own receipt (stories 21.2 and 21.12). */

async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await call(actor);
    if (result.ok) revalidatePath("/receipts");
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("receipt.action_failed", errorFields(error));
    return fail("save_failed", "Couldn't save. Check your connection and try again.");
  }
}

export async function saveReceiptAction(id: string, input: SaveReceiptInput) {
  return run((actor) => saveReceipt(actor, id, input));
}

export async function deleteReceiptAction(id: string) {
  return run((actor) => deleteReceipt(actor, id));
}

export async function setReceiptPaidByAction(id: string, paidBy: PaidBy) {
  return run((actor) => setReceiptPaidBy(actor, id, paidBy));
}

export async function putBackReceiptAction(id: string) {
  return run((actor) => putBackReceipt(actor, id));
}

export async function readReceiptAgainAction(id: string) {
  return run((actor) => readReceiptAgain(actor, id));
}
