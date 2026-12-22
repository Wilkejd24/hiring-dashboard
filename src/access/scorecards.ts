import { z } from "zod";
import { fieldErrors } from "@/src/core/errors";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { assertNotArchivedTx } from "@/src/hiring/archive";
import { scorecardItemsSchema, scorecardSchema } from "@/src/hiring/scorecard-model";
import { myScorecardAsksTx, saveScorecardTx, scorecardInterviewsTx, type ScorecardAsk, type ScorecardInterview, type ScorecardRow } from "@/src/hiring/scorecards";
import { role } from "@/src/hiring/schema";
import { can } from "@/src/identity/permissions";
import { eq } from "drizzle-orm";
import { withAccess, type Actor } from "./index";
import { canSee, roleScopeTx } from "./role-limit";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Interview scorecards through the data access layer (Epic 16 story 5). An
 * interviewer sees other people's scorecards only after submitting their own;
 * hiring managers and admins (`role.manage`) see all. Staff only: nothing here
 * is read by candidate pages, emails or share links. Audit details hold ids and
 * counts only.
 */

export type { ScorecardAsk, ScorecardRow };

export type ScorecardView = {
  items: string[];
  /** How many of the interviewers have submitted. */
  submitted: number;
  expected: number;
  /** The viewer is on the interview. */
  canFill: boolean;
  mine: ScorecardRow | null;
  /** What this viewer may read: everyone's, or only their own. */
  cards: ScorecardRow[];
  /** Others' scorecards exist that the viewer can't read until submitting. */
  hidden: boolean;
  missing: string[];
};

export const SCORECARD_UNAVAILABLE = "You can't fill in a scorecard for this interview.";

const idSchema = z.uuid();

/**
 * The one rule for who reads what: null when the viewer has no part in the
 * interview and doesn't manage roles; others' cards only after their own.
 */
export function scorecardViewFor(i: ScorecardInterview, userId: string, manages: boolean): ScorecardView | null {
  const onIt = i.interviewers.some((p) => p.userId === userId);
  const mine = i.cards.find((c) => c.userId === userId) ?? null;
  if (!manages && !onIt && !mine) return null;
  const all = manages || mine !== null;
  const done = new Set(i.cards.map((c) => c.userId));
  return {
    items: i.items,
    submitted: i.interviewers.filter((p) => done.has(p.userId)).length,
    expected: i.interviewers.length,
    canFill: onIt && i.items.length > 0,
    mine,
    cards: all ? i.cards : [],
    hidden: !all && i.cards.length > 0,
    missing: i.interviewers.filter((p) => !done.has(p.userId)).map((p) => p.name),
  };
}

/** By interview id: what this viewer may see. Interviews the viewer has no part in are left out unless they manage roles. */
export async function listScorecards(actor: Actor | null, applicationId: string, now: Date = new Date()): Promise<Record<string, ScorecardView>> {
  if (!idSchema.safeParse(applicationId).success) return {};
  return withAccess(
    actor,
    { permission: "candidate.view", action: "scorecard.listed", record: { type: "application", id: applicationId }, details: (v) => ({ count: Object.keys(v).length }) },
    async (tx, a) => {
      const manages = can(a.appRole, "role.manage");
      const out: Record<string, ScorecardView> = {};
      for (const i of await scorecardInterviewsTx(tx, applicationId, now)) {
        const view = scorecardViewFor(i, a.userId, manages);
        if (view) out[i.interviewId] = view;
      }
      return out;
    },
  );
}

/** Creates or changes the signed-in interviewer's own scorecard. */
export async function saveScorecard(actor: Actor | null, interviewId: string, raw: unknown, now: Date = new Date()): Promise<ActionResult<{ applicationId: string }>> {
  const record = { type: "interview", id: interviewId };
  const refused = await permissionFirst<{ applicationId: string }>(actor, "note.write_own", "scorecard.submitted", record);
  if (refused) return refused;
  if (!idSchema.safeParse(interviewId).success) return fail("not_found", SCORECARD_UNAVAILABLE);
  const parsed = scorecardSchema.safeParse(raw);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  try {
    const saved = await withAccess<{ applicationId: string; ratedCount: number } | null>(
      actor,
      { permission: "note.write_own", action: "scorecard.submitted", record, details: (r) => ({ applicationId: r.applicationId, ratedCount: r.ratedCount }) },
      async (tx, a) => {
        const done = await saveScorecardTx(tx, interviewId, a.userId, parsed.data, now);
        if (done) await assertNotArchivedTx(tx, done.applicationId);
        return done;
      },
    );
    if (!saved) return fail("not_found", SCORECARD_UNAVAILABLE);
    return ok({ applicationId: saved.applicationId });
  } catch (error) {
    return hiringResult(error);
  }
}

/** The signed-in person's unfilled scorecards, on candidates they may still see. */
export async function listMyScorecardAsks(actor: Actor | null, now: Date = new Date()): Promise<ScorecardAsk[]> {
  return withAccess(
    actor,
    { permission: "candidate.view", action: "scorecard.asks_listed", record: { type: "role" }, details: (r) => ({ count: r.length }) },
    async (tx, a) => {
      const scope = await roleScopeTx(tx, a);
      return (await myScorecardAsksTx(tx, a.userId, now)).filter((s) => canSee(scope, s.roleId, s.applicationId));
    },
  );
}

/** The role's list of things to rate. */
export async function getScorecardItems(actor: Actor | null, roleId: string): Promise<string[]> {
  if (!idSchema.safeParse(roleId).success) return [];
  const found = await withAccess<{ items: string[] } | null>(
    actor,
    { permission: "candidate.view", action: "scorecard.items_viewed", record: { type: "role", id: roleId }, details: (r) => ({ count: r.items.length }) },
    async (tx) => (await tx.select({ items: role.scorecardItems }).from(role).where(eq(role.id, roleId)))[0] ?? null,
  );
  return found?.items ?? [];
}

export async function saveScorecardItems(actor: Actor | null, roleId: string, text: unknown): Promise<ActionResult<{ count: number }>> {
  const record = { type: "role", id: roleId };
  const refused = await permissionFirst<{ count: number }>(actor, "role.manage", "scorecard.items_saved", record);
  if (refused) return refused;
  if (!idSchema.safeParse(roleId).success) return fail("not_found", "This role isn't available.");
  const parsed = scorecardItemsSchema.safeParse(text);
  if (!parsed.success) return fail("invalid_input", parsed.error.issues[0].message);
  const saved = await withAccess<{ count: number } | null>(
    actor,
    { permission: "role.manage", action: "scorecard.items_saved", record, details: (r) => ({ count: r.count }) },
    async (tx) => {
      const rows = await tx.update(role).set({ scorecardItems: parsed.data }).where(eq(role.id, roleId)).returning({ id: role.id });
      return rows.length ? { count: parsed.data.length } : null;
    },
  );
  return saved ? ok(saved) : fail("not_found", "This role isn't available.");
}
