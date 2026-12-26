// Saves a new version of a role's setup: its stages, steps and form questions.

import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import type { Tx } from "@/data/platform/db";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import { notArchivedSql } from "./archive";
import { stageInUseMessage, stageRemovedReason } from "./stage-removal";
import * as schema from "./schema";
import { normalizeDefinition, sameDefinition, sameStages, setupDefinitionSchema, type SetupDefinition } from "./setup-definition";
import { lockRole, FILLED_MESSAGE, currentVersionTx } from "./roles";

export const STALE_SETUP_MESSAGE = "Someone else changed this role's setup. Reload to see their changes.";

export type StagesSave = {
  changed: boolean;
  version: { id: string; version: number };
  previousVersion: number;
  stageCount: number;
  /** Stage ids whose suggested message named a retired or unknown template and was dropped by this save (story 9.6). */
  droppedSuggestions?: string[];
  /** People moved out of removed stages by this save. */
  moved: StageRemovalMove[];
};

/** Where the people in a removed stage go, and how many the person who chose that saw there. */
export type StageRemovals = Record<string, { toStageId?: string; expected?: number }>;
export type StageRemovalMove = { applicationId: string; fromStageId: string; toStageId: string };

/** What a setup save did (AD-5, AD-E4-6): the version saved into or created, and the definition now current. */
export type SetupSave = {
  changed: boolean;
  version: { id: string; version: number };
  previousVersion: number;
  definition: SetupDefinition;
  moved: StageRemovalMove[];
};

/**
 * AD-5, AD-13, AD-E4-6: saves the role's setup definition built by `merge`
 * from the current version, so each editor (stages, steps) changes only its
 * own keys and never drops the other's. Draft: edits the unlocked version 1
 * in place. Past Draft: inserts version n+1, already locked; applications
 * keep their own version for steps and form questions, and use the newest
 * stages. A deep-equal definition changes nothing. A removed stage that holds
 * open applications (archived ones too) needs `removals` to say where they go:
 * they are moved in this transaction, each with a history entry. The role lock
 * keeps anyone from being moved or added into it meanwhile.
 * With `expectedVersion` (the version the editor loaded), refuses
 * `stale_setup` when that is no longer the current version. Null when the
 * role is unknown.
 */
export async function saveSetupTx(
  tx: Tx,
  roleId: string,
  actorUserId: string,
  merge: (current: SetupDefinition) => SetupDefinition,
  opts: { expectedVersion?: number; removals?: StageRemovals } = {},
): Promise<SetupSave | null> {
  const role = await lockRole(tx, roleId);
  if (!role) return null;
  if (role.status === "filled") throw new HiringInputError("role_filled", FILLED_MESSAGE);
  const current = await currentVersionTx(tx, roleId, { lock: true });
  if (opts.expectedVersion !== undefined && opts.expectedVersion !== current.version) {
    throw new HiringInputError("stale_setup", STALE_SETUP_MESSAGE);
  }
  const parsed = normalizeDefinition(setupDefinitionSchema.parse(merge(current.definition)));
  const moved: StageRemovalMove[] = [];
  const base = { previousVersion: current.version, definition: parsed, moved };
  if (sameDefinition(current.definition, parsed)) {
    return { changed: false, version: { id: current.id, version: current.version }, ...base, definition: current.definition };
  }

  const kept = new Set(parsed.stages.map((s) => s.id));
  for (const stage of current.definition.stages.filter((s) => !kept.has(s.id))) {
    const inIt = await tx
      .select({ id: schema.application.id, archived: sql<boolean>`not ${notArchivedSql}` })
      .from(schema.application)
      .where(and(eq(schema.application.roleId, roleId), eq(schema.application.stageId, stage.id), isNull(schema.application.outcome)))
      .orderBy(asc(schema.application.createdAt), asc(schema.application.id))
      .for("update", { of: schema.application });
    const removal = opts.removals?.[stage.id];
    const count = inIt.length;
    const archived = inIt.filter((a) => a.archived).length;
    const details = { stageId: stage.id, count: String(count), archived: String(archived) };
    if (removal?.expected !== undefined && removal.expected !== count) {
      const are = count === 1 ? "1 person is" : `${count} people are`;
      throw new HiringInputError("stage_count_changed", `${are} in "${stage.name}" now. Nothing was changed. Check and try again.`, undefined, details);
    }
    if (count === 0) continue;
    const to = removal?.toStageId;
    if (!to) throw new HiringInputError("stage_in_use", stageInUseMessage(stage.name, count, archived), undefined, details);
    if (!kept.has(to)) throw new HiringInputError("stale_setup", "The stage you chose was removed. Nothing was changed. Choose again.");
    for (const a of inIt) {
      await tx.update(schema.application).set({ stageId: to, updatedAt: new Date() }).where(eq(schema.application.id, a.id));
      await appendHistoryTx(tx, { applicationId: a.id, actorUserId, kind: "stage_changed", fromValue: stage.id, toValue: to, reason: stageRemovedReason(stage.name) });
      moved.push({ applicationId: a.id, fromStageId: stage.id, toStageId: to });
    }
  }

  if (role.status === "draft" && current.lockedAt === null) {
    await tx.update(schema.roleSetupVersion).set({ definition: parsed }).where(eq(schema.roleSetupVersion.id, current.id));
    return { changed: true, version: { id: current.id, version: current.version }, ...base };
  }

  const id = uuidv7();
  const now = new Date();
  await tx.insert(schema.roleSetupVersion).values({
    id,
    roleId,
    version: current.version + 1,
    definition: parsed,
    lockedAt: now,
    createdBy: actorUserId,
    createdAt: now,
  });
  await tx.update(schema.role).set({ updatedAt: now }).where(eq(schema.role.id, roleId));
  return { changed: true, version: { id, version: current.version + 1 }, ...base };
}

export const STALE_STAGES_MESSAGE = "Someone else changed this role's stages. Reload to see their changes.";

/**
 * E02-REQ-05, 08, 09: saves a role's whole stage list (the Setup editor). Only
 * `stages` is taken from the posted definition: the steps and form questions
 * come from the current version (AD-E4-6). With `loaded` (the stages the editor
 * started from), refuses when they have changed since. See `saveSetupTx`.
 */
export async function saveStagesTx(
  tx: Tx,
  roleId: string,
  actorUserId: string,
  definition: SetupDefinition,
  opts: { loaded?: SetupDefinition["stages"]; removals?: StageRemovals } = {},
): Promise<StagesSave | null> {
  const stages = setupDefinitionSchema.parse(definition).stages;
  const save = await saveSetupTx(
    tx,
    roleId,
    actorUserId,
    (current) => {
      if (opts.loaded && !sameStages(current, { ...current, stages: opts.loaded })) throw new HiringInputError("stale_setup", STALE_STAGES_MESSAGE);
      return { ...current, stages };
    },
    { removals: opts.removals },
  );
  if (!save) return null;
  return { changed: save.changed, version: save.version, previousVersion: save.previousVersion, stageCount: save.definition.stages.length, moved: save.moved };
}
