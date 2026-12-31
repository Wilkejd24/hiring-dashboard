import { readAnswers } from "@/data/communications/request";
import { lockRequestTx } from "@/data/communications/request-queries";
import { communicationRequest } from "@/data/communications/schema";
import { churchDate } from "@/data/core/church-date";
import { isId } from "@/data/core/ids";
import { eq } from "drizzle-orm";
import { invalid, Refusal } from "./communications";
import { change, REQUEST_GONE } from "./communications-requests";
import { MANAGE } from "./communications-rules";
import type { Actor } from "./index";
import { planRequestTx, type PlanInput } from "./request-to-plan";

/**
 * Story 22.16: telling people about a request that already has its yes, such as a big event after the meeting. How big it
 * is and where it goes, as in a yes. Only on an accepted request with nothing on the plan.
 */
export async function addPromotion(actor: Actor | null, id: string, input: PlanInput, now: Date = new Date()) {
  return change(actor, MANAGE, "communication_request.promotion_added", async (tx, a) => {
    const row = isId(id) ? await lockRequestTx(tx, id) : null;
    if (!row) throw new Refusal("not_found", REQUEST_GONE);
    const answers = readAnswers(row.answers, row.onDate);
    // A request that asked for telling and lost its item was taken off the plan on purpose.
    if (!canPromote(row, answers.needs, churchDate(now))) throw new Refusal("conflict", "This has changed. Reload the page.");
    const problems: Record<string, string> = {};
    const itemId = await planRequestTx(tx, a, row, answers, input, churchDate(now), problems);
    if (Object.keys(problems).length > 0) throw invalid(problems);
    const stored = row.answers as Record<string, unknown>;
    await tx
      .update(communicationRequest)
      .set({ itemId, answers: { ...stored, needs: [...answers.needs, "tell"] }, answerSeenAt: null, updatedAt: new Date() })
      .where(eq(communicationRequest.id, id));
    return id;
  });
}

/** Whether "Add to this" offers it: not once its day has gone by, when there is nothing left to tell people about. */
export const canPromote = (row: { state: string; itemId: string | null; onDate: string | null }, needs: readonly string[], today: string) =>
  row.state === "accepted" && !row.itemId && !needs.includes("tell") && !(row.onDate && row.onDate < today);
