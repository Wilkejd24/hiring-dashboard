"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { handIn, setReceiptAccount, takeBack } from "@/src/access/receipts-hand-in";
import { emailMileage, emailReceipts, handInMileage, setMyReportEmails, type EmailReceiptsRequest, type MileageReportRequest } from "@/src/access/receipts-report";
import { errorFields } from "@/src/core/log";
import { fail, type ActionResult } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";

/** Handing in, undoing it and picking an account on the Hand in screen (story 21.4), and emailing reports (story 21.11). */

async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await call(actor);
    if (result.ok) {
      revalidatePath("/receipts", "layout");
      revalidatePath("/");
    }
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("hand_in.action_failed", errorFields(error));
    return fail("save_failed", "Couldn't save. Check your connection and try again.");
  }
}

export async function handInAction(input: { receiptIds: string[]; tripIds: string[]; totalCents: number }) {
  return run((actor) => handIn(actor, input));
}

export async function takeBackAction(handInId: string) {
  return run((actor) => takeBack(actor, handInId));
}

export async function setReceiptAccountAction(receiptId: string, accountId: string) {
  return run((actor) => setReceiptAccount(actor, receiptId, accountId));
}

export async function handInMileageAction(input: MileageReportRequest) {
  return run((actor) => handInMileage(actor, input));
}

export async function emailReceiptsAction(input: EmailReceiptsRequest) {
  return run((actor) => emailReceipts(actor, input));
}

export async function emailMileageAction(input: MileageReportRequest & { key: string }) {
  return run((actor) => emailMileage(actor, input));
}

export async function setMyReportEmailsAction(emails: string) {
  return run((actor) => setMyReportEmails(actor, emails));
}
