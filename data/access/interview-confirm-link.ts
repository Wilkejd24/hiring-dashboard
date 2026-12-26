// The request email's one-click Confirm.

import { eq } from "drizzle-orm";
import { type Actor } from "./index";
import { readConfirmToken } from "@/data/hiring/confirm-token";
import { interview } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { confirmRequestedInterview } from "./interview-confirm";

export type TokenConfirm =
  | { kind: "confirmed"; roleId: string; applicationId: string; busyWarning: boolean; unreadable: boolean }
  | { kind: "refused"; reason: "invalid" | "gone" | "passed" | "expired" | "wrong_user" | "forbidden" | "failed"; roleId: string | null; applicationId: string | null };

/**
 * The email's one-click Confirm for a signed-in staff user: checks the token (signature, expiry, the user it
 * was made for), then confirms through the same code as the card. Never called without a session.
 */
export async function confirmWithToken(actor: Actor, token: string, now: Date = new Date()): Promise<TokenConfirm> {
  const claims = await readConfirmToken(token);
  if (!claims) return { kind: "refused", reason: "invalid", roleId: null, applicationId: null };
  const where = await profileOf(claims.i);
  const refuse = (reason: Extract<TokenConfirm, { kind: "refused" }>["reason"]): TokenConfirm => ({ kind: "refused", reason, roleId: where?.roleId ?? null, applicationId: where?.applicationId ?? null });
  if (actor.kind !== "user") return refuse("forbidden");
  if (claims.u !== actor.userId) return refuse("wrong_user");
  if (claims.e <= now.getTime()) return refuse("expired");
  const result = await confirmRequestedInterview(actor, claims.i, { claims, source: "email" }, now);
  if (result.ok) return { kind: "confirmed", roleId: result.data.roleId, applicationId: result.data.applicationId, busyWarning: result.data.busyWarning, unreadable: result.data.unreadable.length > 0 };
  if (result.error.code === "forbidden") return refuse("forbidden");
  if (result.error.code === "passed") return refuse("passed");
  if (result.error.code === "not_requested" || result.error.code === "not_found") return refuse("gone");
  return refuse("failed");
}

async function profileOf(interviewId: string): Promise<{ roleId: string; applicationId: string } | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(interviewId)) return null;
  const { application } = await import("@/data/hiring/schema");
  const [row] = await getDb()
    .select({ applicationId: interview.applicationId, roleId: application.roleId })
    .from(interview)
    .innerJoin(application, eq(application.id, interview.applicationId))
    .where(eq(interview.id, interviewId));
  return row ?? null;
}
