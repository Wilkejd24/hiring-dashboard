// Records what the public form did and what it refused, with no one signed in.

import * as z from "zod";
import { recordAuditEvent } from "@/data/core/audit";
import { applyKeys, countRefusalTx, RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR } from "@/data/hiring/intake-rate-limits";
import { getDb, type Db, type Tx } from "@/data/platform/db";
import { PUBLIC_ACTOR } from "./index";

/**
 * Runs `run` in one transaction and writes its allowed event in the same
 * transaction (AD-E4-1), with no user and `details.actor: "public"`. Null or
 * undefined from `run` writes nothing. Used only by the public intake.
 */
export async function withPublicIntake<T>(
  request: {
    action: string;
    record: { type: string; id?: string | null | ((result: NonNullable<T>) => string | null) };
    details?: (result: NonNullable<T>) => Record<string, unknown>;
  },
  run: (tx: Tx) => Promise<T>,
  db: Db = getDb(),
): Promise<T> {
  return db.transaction(async (tx) => {
    const result = await run(tx);
    if (result === null || result === undefined) return result;
    const { id } = request.record;
    await recordAuditEvent(tx, {
      actorUserId: null,
      action: request.action,
      outcome: "allowed",
      recordType: request.record.type,
      recordId: typeof id === "function" ? id(result) : (id ?? null),
      details: { ...(request.details?.(result) ?? {}), actor: PUBLIC_ACTOR.kind },
    });
    return result;
  });
}

/** Reasons an intake is refused (`intake.refused` details.reason). */
export const intakeRefusals = ["honeypot", "not_listed", "turnstile", "rate_ip", "rate_email", "invalid_input", "file"] as const;
export type IntakeRefusal = (typeof intakeRefusals)[number];

const uuid = z.uuid();

/**
 * Records `intake.refused` (INV-9), at most RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR
 * times an hour per network address: each refusal is counted in
 * `intake_attempt` (kind `refused`, hashed address); past the cap the request
 * is refused the same way but nothing more is written to the permanent audit
 * log. A request with no address is always recorded.
 */
export async function recordRefused(request: { roleId: string; ip: string | null }, reason: IntakeRefusal, extra: Record<string, unknown> = {}, now: Date = new Date()) {
  const id = uuid.safeParse(request.roleId).success ? request.roleId : null;
  const { address } = await applyKeys(request.ip, null, request.roleId);
  await getDb().transaction(async (tx) => {
    if (address && (await countRefusalTx(tx, address, now)) > RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR) return;
    await recordAuditEvent(tx, {
      actorUserId: null,
      action: "intake.refused",
      outcome: "refused",
      recordType: "role",
      recordId: id,
      details: { ...extra, reason, ...(id ? { roleId: id } : {}), actor: PUBLIC_ACTOR.kind },
    });
  });
}
