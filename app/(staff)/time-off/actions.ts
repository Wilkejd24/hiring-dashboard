"use server";

import { answerTimeOff, undoYes } from "@/src/access/time-off-answering";
import { askForTimeOff, changeAsked, markTimeOffSeen, takeBackAsked, type AskInput } from "@/src/access/time-off-asking";
import { getAskForm } from "@/src/access/time-off-views";
import { ok } from "@/src/core/result";
import { run } from "./run";

/** Server actions for time off (epic 24). */

export async function openAskAction() {
  return run(async (actor) => ok(await getAskForm(actor)), false);
}

export async function askForTimeOffAction(input: AskInput) {
  return run((actor) => askForTimeOff(actor, input));
}

export async function changeAskedAction(id: string, stamp: string, input: AskInput) {
  return run((actor) => changeAsked(actor, id, stamp, input));
}

export async function takeBackAskedAction(id: string, stamp: string) {
  return run((actor) => takeBackAsked(actor, id, stamp));
}

export async function answerTimeOffAction(id: string, stamp: string, answer: { yes: true } | { yes: false; reason: string }) {
  return run((actor) => answerTimeOff(actor, id, stamp, answer));
}

export async function undoYesAction(id: string, stamp: string) {
  return run((actor) => undoYes(actor, id, stamp));
}

export async function markTimeOffSeenAction(id: string, stamp: string) {
  return run((actor) => markTimeOffSeen(actor, id, stamp));
}
