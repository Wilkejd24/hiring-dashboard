/** Says what a move would add, before anything is written. */

import { type ActionResult } from "@/data/core/result";
import { sharedSchema } from "@/data/receipts/move/input";
import { NO_DATE, oldTotals, type YearTotals } from "@/data/receipts/move/mapping";
import { planPerson, planShared, type PersonPlan } from "@/data/receipts/move/plan";
import { type Actor } from "./index";
import { attempt, personRequest, read, recorded, Refusal, UNREADABLE } from "./receipts-move-request";

export type CheckYear = YearTotals & { toHandIn: number; drafts: number; handedIn: number; paidBack: number; done: number; tripsToHandIn: number; tripsHandedIn: number };
export type PersonCheck = {
  years: CheckYear[];
  /** What this run would add. */
  adds: { receipts: number; files: number; trips: number; usualTrips: number };
  already: { receipts: number; trips: number };
  emptyDrafts: number;
  problems: string[];
};

function becomes(totals: YearTotals[], plan: PersonPlan): CheckYear[] {
  const years = new Map(totals.map((t) => [t.year, { ...t, toHandIn: 0, drafts: 0, handedIn: 0, paidBack: 0, done: 0, tripsToHandIn: 0, tripsHandedIn: 0 }]));
  // Mapped dates, so a date that is not real is counted under "No date" here as it is in the portal.
  const at = (date: string | null) => years.get(date?.slice(0, 4) ?? NO_DATE) ?? years.get(NO_DATE);
  for (const { row } of plan.receipts) {
    const y = at(row.date);
    if (!y) continue;
    if (row.draft) y.drafts++;
    else if (row.state === "to_hand_in") y.toHandIn++;
    else if (row.state === "handed_in") y.handedIn++;
    else if (row.state === "paid_back") y.paidBack++;
    else y.done++;
  }
  for (const t of plan.trips) {
    const y = at(t.date);
    if (y) y[t.state === "handed_in" ? "tripsHandedIn" : "tripsToHandIn"]++;
  }
  return [...years.values()];
}

/** Writes nothing but the record that it was looked at. */
export async function checkMovePerson(actor: Actor | null, raw: unknown): Promise<ActionResult<PersonCheck>> {
  return attempt(actor, "receipt_move.checked", async () => {
    const { userId, shared, person } = await personRequest(raw);
    return recorded(actor, "receipt_move.checked", { type: "receipt_person", id: userId }, async (tx) => {
      const plan = await planPerson(tx, userId, shared, person);
      return {
        years: becomes(oldTotals(person), plan),
        adds: { receipts: plan.receipts.length, files: plan.files.length, trips: plan.trips.length, usualTrips: plan.usualTrips.length },
        already: plan.already,
        emptyDrafts: plan.emptyDrafts,
        problems: plan.problems,
      };
    });
  });
}

export type SharedCheck = { accounts: number; rates: number; church: boolean; problems: string[] };

export async function checkMoveShared(actor: Actor | null, raw: unknown): Promise<ActionResult<SharedCheck>> {
  return attempt(actor, "receipt_move.checked", async () => {
    const shared = sharedSchema.safeParse(read(raw));
    if (!shared.success) throw new Refusal("invalid_input", UNREADABLE);
    return recorded(actor, "receipt_move.checked", { type: "receipt_move" }, async (tx) => {
      const plan = await planShared(tx, shared.data);
      return { accounts: plan.accounts.add.length, rates: plan.rates.add.length, church: plan.church !== null, problems: plan.problems };
    });
  });
}
