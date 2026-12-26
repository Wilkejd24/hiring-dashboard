"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/data/access";
import {
  addAccount,
  addChartYear,
  applyImport,
  confirmMileageRate,
  previewImport,
  renameAccount,
  saveMileageRate,
  searchChurchPlaces,
  setAccountRetired,
  setChurchPlace,
  setChurchReportEmails,
  setRateCheckMonths,
} from "@/data/access/receipts-setup";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** Server actions for Settings > Receipts (story 21.1). */

async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>, changes: "page" | "everywhere" | "nothing" = "page"): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await call(actor);
    if (result.ok && changes !== "nothing") {
      revalidatePath("/settings/receipts", "layout");
      // The menu and Home follow who the module is open to, and Home asks about the rate.
      revalidatePath("/", changes === "everywhere" ? "layout" : "page");
    }
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("receipt settings action failed", errorFields(error));
    return fail("save_failed", COULD_NOT_SAVE);
  }
}

export async function addAccountAction(input: unknown) {
  return run((actor) => addAccount(actor, input));
}

export async function renameAccountAction(id: string, input: unknown) {
  return run((actor) => renameAccount(actor, id, input));
}

export async function setAccountRetiredAction(id: string, retired: boolean) {
  return run((actor) => setAccountRetired(actor, id, retired));
}

export async function addChartYearAction(input: unknown) {
  return run((actor) => addChartYear(actor, input));
}

export async function previewImportAction(input: unknown) {
  return run((actor) => previewImport(actor, input), "nothing");
}

export async function applyImportAction(input: unknown) {
  return run((actor) => applyImport(actor, input));
}

export async function saveMileageRateAction(id: string | null, input: unknown) {
  return run((actor) => saveMileageRate(actor, id, input));
}

export async function confirmMileageRateAction() {
  return run((actor) => confirmMileageRate(actor));
}

export async function setRateCheckMonthsAction(months: number) {
  return run((actor) => setRateCheckMonths(actor, months));
}

export async function searchChurchPlacesAction(q: string) {
  return run((actor) => searchChurchPlaces(actor, q), "nothing");
}

export async function setChurchPlaceAction(place: unknown) {
  return run((actor) => setChurchPlace(actor, place));
}

export async function setChurchReportEmailsAction(emails: string) {
  return run((actor) => setChurchReportEmails(actor, emails));
}
