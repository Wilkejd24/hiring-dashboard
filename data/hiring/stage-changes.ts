import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import type { Tx } from "@/data/platform/db";
import { HiringInputError } from "./errors";
import { saveSetupTx, type StageRemovalMove, type StageRemovals } from "./role-setup";
import { MAX_STAGE_NAME, moveStage, setupDefinitionSchema, type SetupDefinition, type Stage } from "./setup-definition";

/**
 * Story 17.4: one quick change to a role's stages (board, "Edit stages"). The
 * change is applied to the newest stages, so two people editing at once both
 * keep their work; where the same stage was changed meanwhile it is refused
 * with what changed. `role.manage` is checked by the caller (`data/access/roles.ts`).
 */

const stageName = z
  .string({ error: "Give the stage a name." })
  .trim()
  .min(1, { error: "Give the stage a name." })
  .max(MAX_STAGE_NAME, { error: `Keep stage names under ${MAX_STAGE_NAME + 1} characters.` });

export const stageChangeSchema = z.discriminatedUnion("kind", [
  /** `afterStageId`: null puts it first; left out, last. */
  z.object({ kind: z.literal("add"), name: stageName, afterStageId: z.uuid().nullish() }),
  /** `from`: the name the person saw. */
  z.object({ kind: z.literal("rename"), stageId: z.uuid(), from: z.string(), name: stageName }),
  z.object({ kind: z.literal("move"), stageId: z.uuid(), by: z.union([z.literal(-1), z.literal(1)]) }),
  /** `expected`: how many people the person saw in it. */
  z.object({ kind: z.literal("remove"), stageId: z.uuid(), toStageId: z.uuid().optional(), expected: z.number().int().min(0).optional() }),
  /** Undo of removing an empty stage. */
  z.object({ kind: z.literal("restore"), stage: z.object({ id: z.uuid(), name: stageName, suggestedTemplateId: z.uuid().nullish() }), index: z.number().int().min(0) }),
]);
export type StageChange = z.infer<typeof stageChangeSchema>;

export type StageChangeSave = {
  changed: boolean;
  version: { id: string; version: number };
  previousVersion: number;
  stageCount: number;
  /** The stage added, renamed, moved, removed or restored, as it was before a removal; with its place. */
  stage: Stage | null;
  index: number;
  moved: StageRemovalMove[];
};

const GONE = "That stage was removed by someone else. Nothing was changed.";

export async function changeStageTx(tx: Tx, roleId: string, actorUserId: string, change: StageChange): Promise<StageChangeSave | null> {
  let stage: Stage | null = null;
  let index = -1;
  const newId = uuidv7();
  const removals: StageRemovals = change.kind === "remove" ? { [change.stageId]: { toStageId: change.toStageId, expected: change.expected } } : {};

  const apply = (stages: Stage[]): Stage[] => {
    const at = (id: string) => stages.findIndex((s) => s.id === id);
    switch (change.kind) {
      case "add": {
        const after = change.afterStageId === null ? 0 : change.afterStageId ? at(change.afterStageId) + 1 : stages.length;
        // The stage to follow was removed meanwhile: adding is still safe, at the end.
        index = change.afterStageId && after === 0 ? stages.length : after;
        stage = { id: newId, name: change.name };
        return [...stages.slice(0, index), stage, ...stages.slice(index)];
      }
      case "rename": {
        index = at(change.stageId);
        if (index < 0) throw new HiringInputError("stale_setup", GONE);
        stage = stages[index];
        if (stage.name !== change.from && stage.name !== change.name) {
          throw new HiringInputError("stale_setup", `Someone else renamed this stage to "${stage.name}". Nothing was changed.`);
        }
        return stages.map((s) => (s.id === change.stageId ? { ...s, name: change.name } : s));
      }
      case "move": {
        const from = at(change.stageId);
        if (from < 0) throw new HiringInputError("stale_setup", GONE);
        stage = stages[from];
        const next = moveStage(stages, from, from + change.by);
        index = next.findIndex((s) => s.id === change.stageId);
        return next;
      }
      case "remove": {
        index = at(change.stageId);
        // Already gone: nothing to do.
        if (index < 0) return stages;
        stage = stages[index];
        if (stages.length === 1) throw new HiringInputError("last_stage", "A role needs at least one stage.");
        return stages.filter((s) => s.id !== change.stageId);
      }
      case "restore": {
        stage = change.stage;
        if (at(change.stage.id) >= 0) return stages;
        index = Math.min(change.index, stages.length);
        return [...stages.slice(0, index), change.stage, ...stages.slice(index)];
      }
    }
  };

  const save = await saveSetupTx(
    tx,
    roleId,
    actorUserId,
    (current: SetupDefinition) => {
      const next = { ...current, stages: apply(current.stages) };
      const parsed = setupDefinitionSchema.safeParse(next);
      if (!parsed.success) throw new HiringInputError("invalid_stages", parsed.error.issues[0]?.message ?? "Check the stages.");
      return parsed.data;
    },
    { removals },
  );
  if (!save) return null;
  return {
    changed: save.changed,
    version: save.version,
    previousVersion: save.previousVersion,
    stageCount: save.definition.stages.length,
    stage,
    index,
    moved: save.moved,
  };
}
