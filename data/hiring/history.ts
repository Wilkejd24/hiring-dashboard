import { v7 as uuidv7 } from "uuid";
import type { Tx } from "@/data/platform/db";
import type { HistoryKind } from "./model";
import * as schema from "./schema";

/**
 * The profile history writer (AD-15). Kept in its own file so role,
 * candidate, note and move operations can all use it without import cycles.
 */

export type HistoryEntry = {
  applicationId: string;
  actorUserId: string | null;
  kind: HistoryKind;
  fromValue?: string | null;
  toValue?: string | null;
  reason?: string | null;
  subjectId?: string | null;
};

/** AD-15: the one writer of `application_history`. Call it in the same transaction as the change. */
export async function appendHistoryTx(tx: Tx, entry: HistoryEntry): Promise<string> {
  const id = uuidv7();
  await tx.insert(schema.applicationHistory).values({
    id,
    applicationId: entry.applicationId,
    occurredAt: new Date(),
    actorUserId: entry.actorUserId,
    kind: entry.kind,
    fromValue: entry.fromValue ?? null,
    toValue: entry.toValue ?? null,
    reason: entry.reason ?? null,
    subjectId: entry.subjectId ?? null,
  });
  return id;
}


/** The history kinds that put an application into a stage: its start, or a move. */
const STAGE_ENTRY_KINDS: readonly HistoryKind[] = ["added", "imported", "applied", "stage_changed"];

/**
 * Story 9.2 (E09-REQ-05, 06): what the profile header says about how the application came to be in its stage.
 * `moved`: the latest stage entry is a move by a staff user, so it is shown with their name. Otherwise (the
 * application was added, imported or applied, or a move has no staff actor) only the date is known: "since {date}".
 * Null when the history has no stage entry (it never lacks one in practice).
 */
export type StageSince = { moved: true; by: string; at: Date } | { moved: false; at: Date };

export function latestStageEntry(history: readonly { kind: HistoryKind; occurredAt: Date; actorName: string | null }[]): StageSince | null {
  let latest: (typeof history)[number] | null = null;
  for (const h of history) {
    if (!STAGE_ENTRY_KINDS.includes(h.kind)) continue;
    if (!latest || h.occurredAt.getTime() > latest.occurredAt.getTime()) latest = h;
  }
  if (!latest) return null;
  return latest.kind === "stage_changed" && latest.actorName ? { moved: true, by: latest.actorName, at: latest.occurredAt } : { moved: false, at: latest.occurredAt };
}
