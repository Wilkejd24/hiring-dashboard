// How the Receipts move says counts and failures.

import { NotABackup } from "@/data/receipts/move/backup";
import { StepFailed } from "./api";

export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
export const message = (error: unknown) =>
  error instanceof StepFailed || error instanceof NotABackup ? error.message : "That didn't work. Try again; it carries on where it stopped.";
