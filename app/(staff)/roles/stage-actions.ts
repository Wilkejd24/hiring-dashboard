"use server";

// Server actions that change a role's stages.

import { changeStage, saveStages } from "@/data/access/roles";
import type { ActionResult } from "@/data/core/result";
import type { StageChange } from "@/data/hiring/stage-changes";
import { guarded, revalidateHiring } from "../../../data/access/hiring-action-guard";
import { actor } from "@/data/access/staff-actor";

export type StagesResult = ActionResult<{ version: number; changed: boolean; droppedSuggestions: string[] }>;

/** E02-REQ-05, 08, 09: saves the whole stage list. */
export async function saveStagesAction(
  roleId: string,
  definition: unknown,
  editor?: unknown,
): Promise<StagesResult> {
  const who = await actor();
  const result = await guarded(() => saveStages(who, roleId, definition, editor));
  if (!result.ok) return result;
  revalidateHiring();
  return {
    ok: true,
    data: {
      version: result.data.version.version,
      changed: result.data.changed,
      droppedSuggestions: result.data.droppedSuggestions ?? [],
    },
  };
}

/** Story 17.4: one quick stage change. What comes back is what Undo needs. */
export async function changeStageAction(roleId: string, change: StageChange) {
  const who = await actor();
  const result = await guarded(() => changeStage(who, roleId, change));
  // A refusal can mean the page is out of date, so it is drawn again either way.
  revalidateHiring();
  if (!result.ok) return { ok: false as const, error: { code: result.error.code, message: result.error.message, details: result.error.details } };
  const { changed, stage, index, moved } = result.data;
  return { ok: true as const, data: { changed, stage, index, movedCount: moved.length } };
}
