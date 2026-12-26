/** What the move page shows before a backup is chosen. */

import { asc } from "drizzle-orm";
import { user } from "@/data/core/schema";
import type { PortalChoice } from "@/data/receipts/move/match";
import { takeBackCounts, type TakeBackCounts } from "@/data/receipts/move/take-back";
import { type Actor } from "./index";
import { othersUseReceipts } from "./receipts-finance";
import { recorded } from "./receipts-move-request";

export type MovePage = { people: PortalChoice[]; othersUse: boolean; counts: TakeBackCounts };

export async function getMovePage(actor: Actor | null): Promise<MovePage> {
  return recorded(actor, "receipt_move.viewed", { type: "receipt_move" }, async (tx) => ({
    people: await tx.select({ id: user.id, name: user.name, email: user.email, active: user.active }).from(user).orderBy(asc(user.name), asc(user.id)),
    othersUse: await othersUseReceipts(tx),
    counts: await takeBackCounts(tx),
  }));
}
