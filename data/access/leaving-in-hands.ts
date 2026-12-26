/** What someone still has in each module, read before one is turned off. */

import { and, eq, isNull } from "drizzle-orm";
import { user } from "@/data/core/schema";
import * as s from "@/data/hiring/schema";
import { churchDate } from "@/data/core/church-date";
import { communicationJob } from "@/data/communications/schema";
import { planItemsAheadOf } from "@/data/communications/plan";
import { myTaskRowsTx } from "@/data/hiring/my-tasks";
import { toHandIn } from "@/data/receipts/hand-in";
import { withAccess, type Actor } from "./index";
import { leftLinksTx, leftInterviewsTx, type Leaving } from "./leaving-hiring";
import { isId } from "./receipts-hand-in-access";

export type InHands = Pick<Leaving, "links" | "hiddenLinks" | "interviews" | "hiddenInterviews" | "calendar"> & {
  onboardingTasks: number;
  /** Counts only: an active person's receipts are never opened here. */
  receipts: number;
  trips: number;
  designJobs: number;
  /** Ahead on the plan, with them as the person who has it. */
  planItems: number;
};

/** What someone still has in each module, to read before one is turned off. Nothing changes. Null for an unknown id. */
export async function getInHands(actor: Actor | null, userId: string, now: Date = new Date()): Promise<InHands | null> {
  return withAccess<InHands | null>(
    actor,
    { permission: "user.manage", action: "user.in_hands_viewed", record: { type: "user", id: userId } },
    async (tx, a) => {
      if (!isId(userId)) return null;
      const [known] = await tx.select({ id: user.id }).from(user).where(eq(user.id, userId));
      if (!known) return null;
      const [calendar] = await tx.select({ id: s.calendarConnection.id }).from(s.calendarConnection).where(eq(s.calendarConnection.connectedBy, userId)).limit(1);
      const all = await toHandIn(tx, userId);
      const today = churchDate(now);
      return {
        ...(await leftLinksTx(tx, a, userId)),
        ...(await leftInterviewsTx(tx, a, userId, now)),
        calendar: !!calendar,
        onboardingTasks: (await myTaskRowsTx(tx, userId, now)).filter((t) => t.state === "open").length,
        receipts: all.receipts.length,
        trips: all.trips.length,
        designJobs: await tx.$count(communicationJob, and(eq(communicationJob.ownerId, userId), isNull(communicationJob.doneOn))),
        planItems: await planItemsAheadOf(tx, userId, today),
      };
    },
  );
}
