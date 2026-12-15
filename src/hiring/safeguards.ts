import { and, eq } from "drizzle-orm";
import * as z from "zod";
import { user } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { applicationIdSchema } from "./candidates";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import {
  checklistIncompleteMessage,
  isSafeguardState,
  openSafeguardItems,
  SAFEGUARD_CHECKLIST,
  safeguardItems,
  safeguardStateLabel,
  stateOf,
  type SafeguardItem,
} from "./safeguard-checklist";
import * as schema from "./schema";

/**
 * The works-with-minors safeguard (E06-REQ-24..27, story 6.5): each
 * application's checklist (the background check) and the Hired gate. Each
 * operation takes an open transaction and checks no app-role permission:
 * callers reach them through `src/access/safeguards.ts` and `src/access/moves.ts`.
 */

/** E06-REQ-25, 27: one item and one of its own states; nothing else is accepted. */
export const safeguardCheckSchema = z
  .object({
    item: z.enum(safeguardItems, { error: "Choose a checklist item." }),
    state: z.string({ error: "Choose a state." }),
  })
  .refine((v) => isSafeguardState(v.item, v.state), { error: "Choose a state.", path: ["state"] });

/** One checklist item as the profile shows it (E06-REQ-24). */
export type ChecklistItemView = {
  item: SafeguardItem;
  label: string;
  state: string;
  stateLabel: string;
  /** When and by whom the state was set; null while it is the starting state never set. */
  setAt: Date | null;
  setByName: string | null;
};

export type ChecklistView = { items: ChecklistItemView[]; open: string[]; complete: boolean };

async function storedStates(tx: Tx, applicationId: string) {
  return tx
    .select({ item: schema.safeguardCheck.item, state: schema.safeguardCheck.state, setAt: schema.safeguardCheck.setAt, setByName: user.name })
    .from(schema.safeguardCheck)
    .leftJoin(user, eq(user.id, schema.safeguardCheck.setBy))
    .where(eq(schema.safeguardCheck.applicationId, applicationId));
}

/**
 * E06-REQ-24: the application's works-with-minors checklist, or null when its
 * role does not work with minors (the card is not shown then).
 */
export async function getChecklistTx(tx: Tx, applicationId: string): Promise<ChecklistView | null> {
  const [app] = await tx
    .select({ worksWithMinors: schema.role.worksWithMinors })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(eq(schema.application.id, applicationId));
  if (!app?.worksWithMinors) return null;
  const rows = await storedStates(tx, applicationId);
  const byItem = new Map(rows.map((r) => [r.item, r]));
  const states = new Map(rows.map((r) => [r.item, r.state]));
  const items = SAFEGUARD_CHECKLIST.map((c) => {
    const state = stateOf(c, states);
    const row = byItem.get(c.item);
    // A stored state the constant no longer lists shows as the starting state.
    const known = safeguardStateLabel(c.item, state);
    return {
      item: c.item,
      label: c.label,
      state: known ? state : c.states[0].state,
      stateLabel: known ?? c.states[0].label,
      setAt: row?.setAt ?? null,
      setByName: row?.setByName ?? null,
    };
  });
  const open = openSafeguardItems(states);
  return { items, open, complete: open.length === 0 };
}

export const ENDED_CHECKLIST_MESSAGE = "This application has ended, so its checklist can't change.";

export type SafeguardCheckChange = { applicationId: string; roleId: string; item: SafeguardItem; state: string; changed: boolean };

/**
 * E06-REQ-25, 27: sets one checklist item's state with who and when, and adds
 * a history entry (item and state keys only). Locks the role, then the
 * application, in the order the Hired gate takes them, so a change and a hire
 * never interleave. Refused when the role does not work with minors or the
 * application has an outcome (Hired, Declined, Withdrew). The
 * same state changes nothing. Null when the application is unknown.
 */
export async function setSafeguardCheckTx(
  tx: Tx,
  applicationId: string,
  actorUserId: string,
  input: { item: SafeguardItem; state: string },
): Promise<SafeguardCheckChange | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [ref] = await tx.select({ roleId: schema.application.roleId }).from(schema.application).where(eq(schema.application.id, applicationId));
  if (!ref) return null;
  const [role] = await tx
    .select({ worksWithMinors: schema.role.worksWithMinors })
    .from(schema.role)
    .where(eq(schema.role.id, ref.roleId))
    .for("share");
  const [locked] = await tx
    .select({ outcome: schema.application.outcome })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId))
    .for("update");
  if (!role?.worksWithMinors) {
    throw new HiringInputError("not_works_with_minors", "This role isn't marked as working with minors, so it has no checklist.");
  }
  // Review finding: an ended application's checklist is the record of the decision; it no longer changes.
  if (locked?.outcome) throw new HiringInputError("application_ended", ENDED_CHECKLIST_MESSAGE);
  const base = { applicationId, roleId: ref.roleId, item: input.item, state: input.state };
  const [current] = await tx
    .select({ state: schema.safeguardCheck.state })
    .from(schema.safeguardCheck)
    .where(and(eq(schema.safeguardCheck.applicationId, applicationId), eq(schema.safeguardCheck.item, input.item)));
  const entry = SAFEGUARD_CHECKLIST.find((c) => c.item === input.item)!;
  const before = current?.state ?? entry.states[0].state;
  if (before === input.state) return { ...base, changed: false };
  const now = new Date();
  await tx
    .insert(schema.safeguardCheck)
    .values({ applicationId, item: input.item, state: input.state, setAt: now, setBy: actorUserId })
    .onConflictDoUpdate({
      target: [schema.safeguardCheck.applicationId, schema.safeguardCheck.item],
      set: { state: input.state, setAt: now, setBy: actorUserId },
    });
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "safeguard_check_updated", fromValue: input.item, toValue: input.state });
  return { ...base, changed: true };
}

/**
 * E06-REQ-26: the Hired gate. Call it inside the hire's transaction, after
 * the role and application are locked. WHILE the role's works-with-minors
 * flag is off the gate does not apply (stored states stay). Throws a
 * HiringInputError naming the items not yet complete.
 */
export async function assertHireSafeguardsTx(tx: Tx, roleId: string, applicationId: string): Promise<void> {
  const [role] = await tx.select({ worksWithMinors: schema.role.worksWithMinors }).from(schema.role).where(eq(schema.role.id, roleId));
  if (!role?.worksWithMinors) return;
  const rows = await storedStates(tx, applicationId);
  const open = openSafeguardItems(new Map(rows.map((r) => [r.item, r.state])));
  if (open.length > 0) throw new HiringInputError("safeguards_incomplete", checklistIncompleteMessage(open));
}
