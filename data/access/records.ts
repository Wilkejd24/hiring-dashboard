import * as z from "zod";
import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import {
  activeRoleHoldTx,
  holdIdSchema,
  listActiveHoldsTx,
  placeHoldSchema,
  placeHoldTx,
  releaseHoldTx,
  type ActiveHold,
  type HoldChange,
} from "@/data/hiring/legal-holds";
import {
  dueApplicationsTx,
  keptHiredCountTx,
  PURGE_NOTICE_DAYS,
  PURGE_STARTS_ON,
  RETENTION_PERIOD_CONFIRMED,
  RETENTION_PERIOD_LABEL,
  RETENTION_PERIOD_PENDING_NOTE,
  type DueApplication,
} from "@/data/hiring/retention";
import { canSee, roleScopeTx, type RoleScope } from "./role-limit";
import { withAccess, type Actor } from "./index";
import { lastPurgeRunTx, type LastPurgeRun } from "./purge";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Records: retention and legal holds (story 6.6, E06-REQ-01..10, 15).
 * Placing and releasing holds and the Records page need `record.manage`
 * (hiring manager, admin); interviewers are refused and the refusal recorded.
 * Audit details hold ids, the scope and counts only, never the hold reason (AD-4).
 */

export type { ActiveHold, DueApplication, LastPurgeRun };

export const HOLD_TARGET_NOT_FOUND = "This candidate or role isn't available.";
export const HOLD_NOT_FOUND = "This hold isn't active any more.";

const holdDetails = (h: HoldChange) => ({
  scope: h.scope,
  ...(h.personId ? { personId: h.personId } : {}),
  ...(h.roleId ? { roleId: h.roleId } : {}),
});

/** E06-REQ-07, 10: places a hold on a candidate or a role. Event `legal_hold.placed` (scope and ids). */
export async function placeLegalHold(actor: Actor | null, input: unknown): Promise<ActionResult<{ holdId: string }>> {
  const refused = await permissionFirst<{ holdId: string }>(actor, "record.manage", "legal_hold.placed", { type: "legal_hold" });
  if (refused) return refused;
  const parsed = placeHoldSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  try {
    const hold = await withAccess<HoldChange | null>(
      actor,
      { permission: "record.manage", action: "legal_hold.placed", record: { type: "legal_hold", id: (h) => h.id }, details: holdDetails },
      (tx, a) => placeHoldTx(tx, a.userId, parsed.data),
    );
    return hold ? ok({ holdId: hold.id }) : fail("not_found", HOLD_TARGET_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/** E06-REQ-09: releases a hold, keeping its row. Event `legal_hold.released` (scope and ids). */
export async function releaseLegalHold(actor: Actor | null, holdId: string): Promise<ActionResult<{ holdId: string }>> {
  const record = { type: "legal_hold", id: holdId };
  const refused = await permissionFirst<{ holdId: string }>(actor, "record.manage", "legal_hold.released", record);
  if (refused) return refused;
  if (!holdIdSchema.safeParse(holdId).success) return fail("not_found", HOLD_NOT_FOUND);
  try {
    const hold = await withAccess<HoldChange | null>(
      actor,
      { permission: "record.manage", action: "legal_hold.released", record, details: holdDetails },
      (tx, a) => releaseHoldTx(tx, a.userId, holdId),
    );
    return hold ? ok({ holdId: hold.id }) : fail("not_found", HOLD_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/** The Records page (E06-REQ-01, 02, 07, 15; story 6.7's last purge run). */
export type RecordsPage = {
  period: { label: string; confirmed: boolean; pendingNote: string };
  purgeStartsOn: Date;
  noticeDays: number;
  holds: ActiveHold[];
  due: DueApplication[];
  /** Story 8.2 (E08-REQ-11): Hired applications the exemption keeps, a count only; 0 when the exemption is off. */
  keptHiredCount: number;
  /** Story 6.7: the last purge run (counts only) and the stored files still waiting to be deleted. */
  purge: { lastRun: LastPurgeRun | null; filesPending: number; retryDays: number };
};

/** A role hold on a hidden role, or a hold on someone whose only application is there, is left out. */
function holdVisible(scope: RoleScope, hold: ActiveHold): boolean {
  if (hold.roleId) return canSee(scope, hold.roleId);
  return !hold.newestApplication || canSee(scope, hold.newestApplication.roleId);
}

/** E06-REQ-02, 15: the retention period, active holds and purges due soon. Event `records.viewed` (counts). */
export async function getRecordsPage(actor: Actor | null, now: Date = new Date()): Promise<RecordsPage> {
  return withAccess<RecordsPage>(
    actor,
    {
      permission: "record.manage",
      action: "records.viewed",
      record: { type: "records" },
      details: (p) => ({ activeHoldCount: p.holds.length, dueCount: p.due.length, keptHiredCount: p.keptHiredCount }),
    },
    async (tx, a) => {
      const scope = await roleScopeTx(tx, a);
      return {
        period: { label: RETENTION_PERIOD_LABEL, confirmed: RETENTION_PERIOD_CONFIRMED, pendingNote: RETENTION_PERIOD_PENDING_NOTE },
        purgeStartsOn: PURGE_STARTS_ON,
        noticeDays: PURGE_NOTICE_DAYS,
        holds: (await listActiveHoldsTx(tx)).filter((h) => holdVisible(scope, h)),
        due: (await dueApplicationsTx(tx, now)).filter((d) => canSee(scope, d.roleId)),
        keptHiredCount: await keptHiredCountTx(tx),
        purge: await lastPurgeRunTx(tx),
      };
    },
  );
}

/** The role's active hold for its Setup tab, or `{ hold: null }`. Event `legal_hold.listed` on the role. */
export async function getRoleHold(actor: Actor | null, roleId: string): Promise<{ hold: ActiveHold | null }> {
  if (!z.uuid().safeParse(roleId).success) return { hold: null };
  return withAccess<{ hold: ActiveHold | null }>(
    actor,
    {
      permission: "record.manage",
      action: "legal_hold.listed",
      record: { type: "role", id: roleId },
      details: (r) => ({ activeHoldCount: r.hold ? 1 : 0 }),
    },
    async (tx) => ({ hold: await activeRoleHoldTx(tx, roleId) }),
  );
}
