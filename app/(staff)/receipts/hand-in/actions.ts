"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { handIn, setReceiptAccount, takeBack } from "@/data/access/receipts-hand-in";
import { emailMileage, emailReceipts, handInMileage, setMyReportEmails, type EmailReceiptsRequest, type MileageReportRequest } from "@/data/access/receipts-report";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { runAfterResponse } from "@/data/http/after-response";
import { requireStaffSession } from "@/data/identity/session";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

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
    return fail("save_failed", COULD_NOT_SAVE);
  }
}

export async function handInAction(input: { receiptIds: string[]; tripIds: string[]; totalCents: number; asBefore?: boolean }) {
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

/** Sending and marking go on when the person closes the page meanwhile: an email that went must not stay unmarked. */
function toTheEnd<T>(work: Promise<T>): Promise<T> {
  runAfterResponse(() => work.catch(() => null));
  return work;
}

export async function emailReceiptsAction(input: EmailReceiptsRequest) {
  return run((actor) => toTheEnd(emailReceipts(actor, input)));
}

export async function emailMileageAction(input: MileageReportRequest & { key: string }) {
  return run((actor) => toTheEnd(emailMileage(actor, input)));
}

export async function setMyReportEmailsAction(emails: string) {
  return run((actor) => setMyReportEmails(actor, emails));
}
