/** "Later" on a row of Today, and its Undo. */

import { setLaterTx, todayKinds, undoLaterTx, type TodayKind } from "@/data/hiring/today";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { z } from "zod";
import { withAccess, type Actor } from "./index";
import { hiringResult } from "./roles";

const laterSchema = z.object({ subject: z.enum(["application", "role", "job_board_post", "user"]), id: z.uuid(), kinds: z.array(z.enum(todayKinds)).min(1).max(todayKinds.length) });
export type LaterInput = z.input<typeof laterSchema>;

/** "Later" and its Undo, for this user only. The record type puts it under the role limit like any other read of that candidate. */
export async function setLater(actor: Actor | null, raw: LaterInput, undo: boolean, now: Date = new Date()): Promise<ActionResult<{ done: true }>> {
  const parsed = laterSchema.safeParse(raw);
  if (!parsed.success) return fail("invalid_input", "That item isn’t there any more.");
  const { subject, id } = parsed.data;
  // A row can hold two lines of one kind (two interviews moved); each kind is recorded once.
  const kinds = [...new Set(parsed.data.kinds)];
  try {
    const done = await withAccess<{ done: true } | null>(
      actor,
      { permission: "candidate.view", action: undo ? "today.later_undone" : "today.later_set", record: { type: subject, id }, details: { kinds: kinds as TodayKind[] } },
      async (tx, a) => {
        if (subject === "user" && id !== a.userId) return null;
        if (undo) await undoLaterTx(tx, a.userId, id, kinds);
        else await setLaterTx(tx, a.userId, id, subject === "application" ? id : null, kinds, now);
        return { done: true };
      },
    );
    return done ? ok(done) : fail("not_found", "That item isn’t there any more.");
  } catch (error) {
    return hiringResult(error);
  }
}
