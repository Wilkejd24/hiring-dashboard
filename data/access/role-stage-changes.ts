// Saves changes to a role's stages.

import * as z from "zod";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { listTemplatesTx } from "@/data/comms/messages/templates";
import { roleIdSchema } from "@/data/hiring/roles";
import { saveStagesTx, type StagesSave, type StageRemovalMove } from "@/data/hiring/role-setup";
import { changeStageTx, stageChangeSchema, type StageChangeSave } from "@/data/hiring/stage-changes";
import { setupDefinitionSchema, stageSchema } from "@/data/hiring/setup-definition";
import { withAccess, type Actor } from "./index";
import { permissionFirst, ROLE_NOT_FOUND, hiringResult } from "./role-results";

const stagesEditorSchema = z.object({
  /** The stages the Setup editor started from, to refuse a save over someone else's change. */
  loaded: z.array(stageSchema).optional(),
  removals: z.record(z.uuid(), z.object({ toStageId: z.uuid().optional(), expected: z.number().int().min(0).optional() })).optional(),
});

/** `role.stages_changed` details: versions and counts, and who a removal moved (ids only). */
function stagesChanged(r: { version: { id: string; version: number }; previousVersion: number; stageCount: number; moved: StageRemovalMove[] }) {
  return {
    setupVersionId: r.version.id,
    fromVersion: r.previousVersion,
    toVersion: r.version.version,
    stageCount: r.stageCount,
    ...(r.moved.length > 0 ? { movedCount: r.moved.length, movedApplicationIds: r.moved.map((m) => m.applicationId) } : {}),
  };
}

/**
 * E02-REQ-05, 08, 09: saves the whole stage list. Draft: edits version 1;
 * past Draft: inserts the next version. Event `role.stages_changed`. `editor`
 * holds the stages the editor loaded and where the people in removed stages go.
 */
export async function saveStages(actor: Actor | null, roleId: string, definition: unknown, editor: unknown = {}): Promise<ActionResult<StagesSave>> {
  const refused = await permissionFirst<StagesSave>(actor, "role.manage", "role.stages_changed", { type: "role", id: roleId });
  if (refused) return refused;
  const parsed = setupDefinitionSchema.safeParse(definition);
  const extra = stagesEditorSchema.safeParse(editor);
  if (!parsed.success || !extra.success) {
    const message = parsed.error?.issues[0]?.message ?? "Check the stages.";
    return fail("invalid_stages", message, { stages: message });
  }
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    let unchanged: StagesSave | null = null;
    let dropped: string[] = [];
    const result = await withAccess<StagesSave | null>(
      actor,
      { permission: "role.manage", action: "role.stages_changed", record: { type: "role", id: roleId }, details: stagesChanged },
      async (tx, a) => {
        // Story 9.6 (E09-REQ-23): a suggestion naming a retired or unknown template is dropped; the setup still saves.
        const active = new Set((await listTemplatesTx(tx)).map((t) => t.id));
        dropped = parsed.data.stages.filter((s) => s.suggestedTemplateId && !active.has(s.suggestedTemplateId)).map((s) => s.id);
        const stages = parsed.data.stages.map(({ suggestedTemplateId, ...stage }) => (suggestedTemplateId && active.has(suggestedTemplateId) ? { ...stage, suggestedTemplateId } : stage));
        const removals = Object.fromEntries(Object.entries(extra.data.removals ?? {}));
        const save = await saveStagesTx(tx, roleId, a.userId, { ...parsed.data, stages }, { loaded: extra.data.loaded, removals });
        if (save && !save.changed) {
          unchanged = save;
          return null;
        }
        return save;
      },
    );
    // The editor is told which suggestions were dropped, so it never shows them as saved.
    if (result) return ok({ ...result, droppedSuggestions: dropped });
    return unchanged ? ok({ ...(unchanged as StagesSave), droppedSuggestions: dropped }) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/** Story 17.4: one quick change (add, rename, move, remove, undo) from the board or "Edit stages". Event `role.stages_changed`. */
export async function changeStage(actor: Actor | null, roleId: string, input: unknown): Promise<ActionResult<StageChangeSave>> {
  const refused = await permissionFirst<StageChangeSave>(actor, "role.manage", "role.stages_changed", { type: "role", id: roleId });
  if (refused) return refused;
  const parsed = stageChangeSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_stages", parsed.error.issues[0]?.message ?? "Check the stages.");
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    let unchanged: StageChangeSave | null = null;
    const result = await withAccess<StageChangeSave | null>(
      actor,
      { permission: "role.manage", action: "role.stages_changed", record: { type: "role", id: roleId }, details: stagesChanged },
      async (tx, a) => {
        const save = await changeStageTx(tx, roleId, a.userId, parsed.data);
        if (save && !save.changed) {
          unchanged = save;
          return null;
        }
        return save;
      },
    );
    const value = result ?? (unchanged as StageChangeSave | null);
    return value ? ok(value) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}
