// The one way into a single offboarding: who the person is now, and whether it is theirs to run.

import { eq } from "drizzle-orm";
import * as z from "zod";
import { recordAuditEvent } from "@/data/core/audit";
import { can } from "@/data/identity/permissions";
import { getActorStateTx } from "@/data/identity/users";
import { offboarding } from "@/data/offboarding/run-schema";
import { mayRun, type Viewer } from "@/data/offboarding/who";
import type { Offboarding } from "@/data/offboarding/runs";
import type { Tx } from "@/data/platform/db";
import type { Actor, UserActor } from "./index";

/**
 * Every log line about one offboarding has this record type and its id, so that the access log can keep all of them
 * from the person leaving. No line names a person in its details.
 */
export const RUN_RECORD = "offboarding";

export type RunViewer = Viewer & { actor: UserActor };

/** The actor as they are now; null when they may no longer do anything. */
export async function runViewerTx(tx: Tx, actor: Actor | null): Promise<RunViewer | null> {
  if (actor?.kind !== "user") return null;
  const state = await getActorStateTx(tx, actor.userId);
  if (!state?.active) return null;
  const { active: _, ...access } = state;
  return { userId: actor.userId, admin: can(state, "user.manage"), actor: { ...actor, ...access } };
}

/** The offboarding, only for whoever may run it. Anyone else gets what a made-up id gets. `lock` for a change. */
export async function runForTx(tx: Tx, viewer: RunViewer | null, runId: string, lock = false): Promise<Offboarding | null> {
  if (!viewer || !z.uuid().safeParse(runId).success) return null;
  const query = tx.select().from(offboarding).where(eq(offboarding.id, runId));
  const [found] = await (lock ? query.for("no key update") : query);
  return found && mayRun(viewer, found) ? found : null;
}

export async function recordRunTx(tx: Tx, userId: string, action: string, runId: string | null, details: Record<string, unknown> = {}, outcome: "allowed" | "refused" = "allowed") {
  await recordAuditEvent(tx, { actorUserId: userId, action, outcome, recordType: RUN_RECORD, recordId: runId, details });
}
