"use server";

import { addTimeOff, correctAdded, getAddForm, removeAdded, type DaysInput } from "@/data/access/time-off-adding";
import { cancelTimeOff, changeYes } from "@/data/access/time-off-after-yes";
import type { AskInput } from "@/data/access/time-off-asking";
import { ok } from "@/data/core/result";
import { run } from "./run";

/** Server actions for changing days after a yes, cancelling and adding (story 24.4). */

export async function changeYesAction(id: string, stamp: string, input: AskInput) {
  return run((actor) => changeYes(actor, id, stamp, input));
}

export async function cancelTimeOffAction(id: string, stamp: string) {
  return run((actor) => cancelTimeOff(actor, id, stamp));
}

export async function openAddAction() {
  return run(async (actor) => ok(await getAddForm(actor)), false);
}

export async function addTimeOffAction(personId: string, input: DaysInput) {
  return run((actor) => addTimeOff(actor, personId, input));
}

export async function correctAddedAction(id: string, stamp: string, input: DaysInput) {
  return run((actor) => correctAdded(actor, id, stamp, input));
}

export async function removeAddedAction(id: string, stamp: string) {
  return run((actor) => removeAdded(actor, id, stamp));
}
