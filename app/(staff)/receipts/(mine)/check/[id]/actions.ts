"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { deleteReceipt, putBackReceipt, readReceiptAgain, saveReceipt, setReceiptPaidBy, type SaveReceiptInput } from "@/data/access/receipts-add";
import type { PaidBy } from "@/data/receipts/model";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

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
    return fail("save_failed", COULD_NOT_SAVE);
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
