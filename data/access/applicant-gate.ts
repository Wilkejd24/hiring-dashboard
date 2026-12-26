// The only way the applicant acts: the link is checked, what it did is recorded and refusals are capped.

import { and, eq, gte, sql } from "drizzle-orm";
import { recordAuditEvent } from "@/data/core/audit";
import { NotPermittedError } from "@/data/core/errors";
import { auditEvent } from "@/data/core/schema";
import {
  endOlderLinksTx,
  lockOpenedLinkTx,
  findLinkTx,
  hashToken,
  isTokenShaped,
  linkState,
  type FoundLink,
  type LinkRefusal,
} from "@/data/hiring/applicant-links";
import { applyKeys, countRefusalTx, RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR } from "@/data/hiring/intake-rate-limits";
import { getDb, type Db, type Tx } from "@/data/platform/db";
import { type ApplicantActor } from "./index";

/**
 * Writes one refusal event from someone not signed in, at most
 * RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR an hour per network address (the
 * same counter as the application form's refusals), so random tokens or
 * floods cannot grow the permanent audit log without bound. A request with no
 * address is always recorded.
 */
export async function recordCappedRefusal(
  ip: string | null,
  event: { action: string; recordType: string; recordId: string | null; details: Record<string, unknown> },
  now: Date,
  db: Db = getDb(),
) {
  const { address } = await applyKeys(ip, null, "");
  await db.transaction(async (tx) => {
    if (address && (await countRefusalTx(tx, address, now)) > RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR) return;
    await recordAuditEvent(tx, { actorUserId: null, outcome: "refused", ...event });
  });
}

export type ApplicantAccess<T> =
  | { ok: true; value: T; actor: ApplicantActor }
  | { ok: false; rule: LinkRefusal; denied?: undefined }
  /** A working link, refused by a domain rule (AD-20): `run` threw NotPermittedError; recorded with `rule`. */
  | { ok: false; rule: string; denied: { message: string } };

export type ApplicantRequest<T> = {
  /** Audit event name, `noun.verb`. */
  action: string;
  /** Extra details for the allowed event: ids, enum values and counts only. */
  details?: (result: NonNullable<T>) => Record<string, unknown>;
  /**
   * Record the allowed event at most once an hour per link (page views and
   * opens repeat often, email scanners open links too), so the permanent
   * audit log cannot grow without bound.
   */
  oncePerHourPerLink?: boolean;
};

const HOUR_MS = 60 * 60 * 1000;

/** True when `action` was already recorded as allowed for this link in the last hour. */
async function recordedWithinHourTx(tx: Tx, action: string, actor: ApplicantActor, now: Date): Promise<boolean> {
  const [row] = await tx
    .select({ id: auditEvent.id })
    .from(auditEvent)
    .where(
      and(
        eq(auditEvent.recordId, actor.applicationId),
        eq(auditEvent.action, action),
        eq(auditEvent.outcome, "allowed"),
        gte(auditEvent.occurredAt, new Date(now.getTime() - HOUR_MS)),
        sql`${auditEvent.details}->>'linkId' = ${actor.linkId}`,
      ),
    )
    .limit(1);
  return Boolean(row);
}

export type Context = { ip: string | null; now?: Date };

/**
 * AD-E4-1: hashes the token, loads its link in the transaction and either
 * refuses (records `applicant_link.refused` with `rule` `unknown`, `replaced`
 * or `expired`, capped per address; `run` never runs) or runs `run` with an
 * actor scoped to that one application and records `action` in the same
 * transaction (no user, `details.actor: "applicant"`, the application and
 * link ids). `run` returning null or undefined records nothing. `run`
 * throwing NotPermittedError (AD-20) rolls back and records `action` as
 * refused with the rule; other errors are thrown.
 */
export async function withApplicantAccess<T>(
  token: string,
  request: ApplicantRequest<NoInfer<T>>,
  run: (tx: Tx, actor: ApplicantActor) => Promise<T>,
  context: Context,
  db: Db = getDb(),
): Promise<ApplicantAccess<T>> {
  const now = context.now ?? new Date();
  let seen: ApplicantActor | null = null;
  let outcome: { ok: true; value: T; actor: ApplicantActor } | { ok: false; rule: LinkRefusal; link: FoundLink | null };
  try {
    outcome = await db.transaction(async (tx): Promise<{ ok: true; value: T; actor: ApplicantActor } | { ok: false; rule: LinkRefusal; link: FoundLink | null }> => {
      const link = isTokenShaped(token) ? await findLinkTx(tx, await hashToken(token)) : null;
      const state = linkState(link, now);
      if (state !== "ok" || !link) return { ok: false, rule: state === "ok" ? "unknown" : state, link };
      const actor: ApplicantActor = { kind: "applicant", applicationId: link.applicationId, linkId: link.linkId };
      seen = actor;
      const value = await run(tx, actor);
      const skip = request.oncePerHourPerLink && (await recordedWithinHourTx(tx, request.action, actor, now));
      if (value !== null && value !== undefined && !skip) {
        await recordAuditEvent(tx, {
          actorUserId: null,
          action: request.action,
          outcome: "allowed",
          recordType: "application",
          recordId: actor.applicationId,
          details: { ...(request.details?.(value) ?? {}), applicationId: actor.applicationId, linkId: actor.linkId, actor: "applicant" },
        });
      }
      return { ok: true, value, actor };
    });
  } catch (error) {
    const actor = seen as ApplicantActor | null;
    if (!(error instanceof NotPermittedError) || !actor) throw error;
    // AD-20: rolled back; the refusal is recorded with its rule (capped per address like other applicant refusals).
    await recordCappedRefusal(
      context.ip,
      {
        action: request.action,
        recordType: "application",
        recordId: actor.applicationId,
        details: { rule: error.rule, applicationId: actor.applicationId, linkId: actor.linkId, actor: "applicant" },
      },
      now,
      db,
    );
    return { ok: false, rule: error.rule, denied: { message: error.message } };
  }
  if (outcome.ok) return outcome;
  const { rule } = outcome;
  const link = "link" in outcome ? outcome.link : null;
  await recordCappedRefusal(
    context.ip,
    {
      action: "applicant_link.refused",
      recordType: "application",
      recordId: link?.applicationId ?? null,
      details: { rule, ...(link ? { applicationId: link.applicationId, linkId: link.linkId } : {}), actor: "applicant" },
    },
    now,
    db,
  );
  return { ok: false, rule };
}

/**
 * E04-REQ-17, 18: `GET /my/open/<token>`. True when the link works: the
 * application's links issued before this one are ended in the same
 * transaction (forwarded and older links die once a newer one is used; a
 * newer link keeps working when an older one is opened) and `applicant_link.opened`
 * is recorded (once an hour per link, with how many links were ended); the
 * route then sets the cookie and redirects to `/my`. False when refused
 * (recorded); the route redirects to `/my/expired`.
 */
export async function openApplicantLink(token: string, context: Context): Promise<boolean> {
  const now = context.now ?? new Date();
  const result = await withApplicantAccess<{ ended: number; stale: boolean }>(
    token,
    { action: "applicant_link.opened", details: (r) => ({ endedLinkCount: r.ended }), oncePerHourPerLink: true },
    async (tx, actor) => {
      // Re-checked under the links' lock: a newer link opened at the same moment may have ended this one.
      const opened = await lockOpenedLinkTx(tx, actor.applicationId, actor.linkId);
      return { ended: await endOlderLinksTx(tx, actor.applicationId, actor.linkId, now), stale: !opened || opened.replacedAt !== null };
    },
    { ...context, now },
  );
  return result.ok && !result.value.stale;
}
