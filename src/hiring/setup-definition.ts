import { v7 as uuidv7 } from "uuid";
import * as z from "zod";

/**
 * The setup definition (AD-13): one value per role setup version, validated by
 * this schema on the server and in the stage editor. formatVersion 1: Epic 2
 * owns `stages`; E04 adds `candidateSteps` and `formQuestions` as optional keys.
 *
 * A stage keeps its `id` across versions when renamed or reordered, so each
 * application's `stage_id` can be shown by its newest name (E02-UX-19).
 */

export const MAX_STAGES = 20;
export const MAX_STAGE_NAME = 60;

const stageSchema = z.object({
  id: z.uuid({ error: "Each stage needs an id." }),
  name: z
    .string()
    .trim()
    .min(1, { error: "Give every stage a name." })
    .max(MAX_STAGE_NAME, { error: `Keep stage names under ${MAX_STAGE_NAME + 1} characters.` }),
});

export const setupDefinitionSchema = z
  .strictObject({
    formatVersion: z.literal(1),
    stages: z
      .array(stageSchema)
      .min(1, { error: "A role needs at least one stage." })
      .max(MAX_STAGES, { error: `A role can have at most ${MAX_STAGES} stages.` }),
  })
  .superRefine((definition, ctx) => {
    const names = new Set<string>();
    const ids = new Set<string>();
    definition.stages.forEach((stage, index) => {
      const key = stage.name.toLowerCase();
      if (names.has(key)) {
        ctx.addIssue({ code: "custom", path: ["stages", index, "name"], message: `There is already a stage called "${stage.name}".` });
      }
      if (ids.has(stage.id)) {
        ctx.addIssue({ code: "custom", path: ["stages", index, "id"], message: "Each stage needs its own id." });
      }
      names.add(key);
      ids.add(stage.id);
    });
  });

export type SetupDefinition = z.infer<typeof setupDefinitionSchema>;
export type Stage = SetupDefinition["stages"][number];

/** The parent PRD's default stages. Hired, Declined and Withdrew are outcomes, not stages. */
export const DEFAULT_STAGE_NAMES = [
  "Applied",
  "Interview",
  "Committee review",
  "Committee interview",
  "Committee vote",
  "Consistory vote",
] as const;

/** E02-REQ-04: the stages a new role starts with, each with a fresh id. */
export function defaultSetupDefinition(): SetupDefinition {
  return { formatVersion: 1, stages: DEFAULT_STAGE_NAMES.map((name) => ({ id: uuidv7(), name })) };
}

/** True when both definitions list the same stages, names and order. */
export function sameStages(a: SetupDefinition, b: SetupDefinition): boolean {
  return a.stages.length === b.stages.length && a.stages.every((s, i) => s.id === b.stages[i].id && s.name === b.stages[i].name);
}

/**
 * Moves the item at `from` to position `to` (the stage editor's ↑/↓ and drag).
 * Always returns a new array; an out-of-range or equal index returns a copy.
 */
export function moveStage<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const inRange = (i: number) => Number.isInteger(i) && i >= 0 && i < list.length;
  if (from === to || !inRange(from) || !inRange(to)) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** A stage as shown: its name, and the version tag when it is not in the current version. */
export type StageLabel = { stageId: string; name: string; versionTag: number | null };

/**
 * AD-13 / E02-UX-19: an application's stage by its name in the role's current
 * version; a stage missing from it shows its own version's name with "vN".
 */
export function stageLabel(
  stageId: string,
  own: { version: number; definition: SetupDefinition },
  current: { definition: SetupDefinition },
): StageLabel {
  const newest = current.definition.stages.find((s) => s.id === stageId);
  if (newest) return { stageId, name: newest.name, versionTag: null };
  const old = own.definition.stages.find((s) => s.id === stageId);
  return { stageId, name: old?.name ?? "Unknown stage", versionTag: own.version };
}

/** "Committee interview v1" for a removed stage; the plain name otherwise. */
export function stageLabelText(label: StageLabel): string {
  return label.versionTag === null ? label.name : `${label.name} v${label.versionTag}`;
}
