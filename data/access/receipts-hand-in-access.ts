/** The permission check and the record that every hand-in read or change goes through. */

import * as z from "zod";
import { can, type Permission } from "@/data/identity/permissions";
import type { Tx } from "@/data/platform/db";
import { withAccess, type Actor, type UserActor } from "./index";

export const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;
export const openTx = async (tx: Tx, actor: UserActor) => can(actor, "receipts.use");

/** One recorded read or change of receipts. A module closed to the person answers null. */
export function run<T>(actor: Actor | null, permission: Permission, action: string, id: string | null, work: (tx: Tx, actor: UserActor) => Promise<T | null>, details?: (result: NonNullable<T>) => Record<string, unknown>) {
  return withAccess<T | null>(
    actor,
    {
      permission,
      action,
      allowedAction: (r) => ((r as { ok?: boolean }).ok === false ? `${action}_refused` : action),
      record: { type: "receipt_hand_in", id },
      details: (r) => (details ? details(r as NonNullable<T>) : {}),
    },
    async (tx, a) => ((await openTx(tx, a)) ? work(tx, a) : null),
  );
}

export const CLOSED = "Receipts isn't available.";
export const HAND_IN_GONE = "This hand-in isn't there any more. Reload the page.";
