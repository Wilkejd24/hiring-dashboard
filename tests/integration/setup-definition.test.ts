import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it } from "vitest";
import { getApplication } from "@/data/access/candidates";
import { moveStage } from "@/data/access/moves";
import { retireTemplate } from "@/data/access/messages";
import { getRole, saveStages } from "@/data/access/roles";
import { message } from "@/data/comms/schema";
import { STARTER_TEMPLATES } from "@/data/comms/starter-templates";
import { normalizeDefinition, sameDefinition, sameStages, setupDefinitionSchema } from "@/data/hiring/setup-definition";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase } from "./helpers";

/** Story 9.6 (E09-REQ-23..26): a stage may name one suggested message template; a move only offers it. */

const NEXT_STEP = STARTER_TEMPLATES.find((t) => t.name === "Application update")!;

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  const definition = (await getRole(hm, role.id))!.role.currentVersion.definition;
  return { hm, role, sam, definition };
}

const withSuggestion = (definition: Awaited<ReturnType<typeof setup>>["definition"], index: number, suggestedTemplateId: string | null) => ({
  ...definition,
  stages: definition.stages.map((s, i) => (i === index ? { ...s, suggestedTemplateId } : s)),
});

describe("the definition (E09-REQ-23)", () => {
  it("a stage takes an optional template id: absent, null or a uuid; anything else is refused", () => {
    const base = { formatVersion: 1, stages: [{ id: uuidv7(), name: "Applied" }] };
    expect(setupDefinitionSchema.safeParse(base).success).toBe(true);
    expect(setupDefinitionSchema.safeParse({ ...base, stages: [{ ...base.stages[0], suggestedTemplateId: null }] }).success).toBe(true);
    expect(setupDefinitionSchema.safeParse({ ...base, stages: [{ ...base.stages[0], suggestedTemplateId: uuidv7() }] }).success).toBe(true);
    expect(setupDefinitionSchema.safeParse({ ...base, stages: [{ ...base.stages[0], suggestedTemplateId: "not-an-id" }] }).success).toBe(false);
  });

  it("no suggestion and a null suggestion are the same definition; a different template is not", () => {
    const id = uuidv7();
    const a = { formatVersion: 1 as const, stages: [{ id, name: "Applied" }] };
    const b = { formatVersion: 1 as const, stages: [{ id, name: "Applied", suggestedTemplateId: null }] };
    const c = { formatVersion: 1 as const, stages: [{ id, name: "Applied", suggestedTemplateId: uuidv7() }] };
    expect(sameDefinition(a, b)).toBe(true);
    expect(sameStages(a, b)).toBe(true);
    expect(sameDefinition(a, c)).toBe(false);
    expect(sameStages(a, c)).toBe(false);
    expect(normalizeDefinition(b).stages[0]).toEqual({ id, name: "Applied" });
  });
});

describe("saving stages", () => {
  beforeEach(resetDatabase);

  it("E09-REQ-23: a suggestion for an active template is kept, shows in the next version, and clearing it saves again", async () => {
    const { hm, role, definition } = await setup();
    const saved = await saveStages(hm, role.id, withSuggestion(definition, 1, NEXT_STEP.id));
    expect(saved).toMatchObject({ ok: true, data: { changed: true } });
    const stages = (await getRole(hm, role.id))!.role.currentVersion.definition.stages;
    expect(stages[1].suggestedTemplateId).toBe(NEXT_STEP.id);
    expect(stages[0].suggestedTemplateId ?? null).toBeNull();
    // Saving the same thing again changes nothing; clearing is a change.
    expect(await saveStages(hm, role.id, withSuggestion(definition, 1, NEXT_STEP.id))).toMatchObject({ ok: true, data: { changed: false } });
    expect(await saveStages(hm, role.id, withSuggestion(definition, 1, null))).toMatchObject({ ok: true, data: { changed: true } });
    expect((await getRole(hm, role.id))!.role.currentVersion.definition.stages[1].suggestedTemplateId ?? null).toBeNull();
  });

  it("E09-REQ-23: a suggestion naming a retired or unknown template is dropped and the setup still saves", async () => {
    const { hm, role, definition } = await setup();
    expect(await retireTemplate(hm, NEXT_STEP.id)).toMatchObject({ ok: true });
    // The save says which suggestion it dropped, so the editor never shows it as saved.
    expect(await saveStages(hm, role.id, withSuggestion(definition, 1, NEXT_STEP.id))).toMatchObject({ ok: true, data: { droppedSuggestions: [definition.stages[1].id] } });
    expect((await getRole(hm, role.id))!.role.currentVersion.definition.stages[1].suggestedTemplateId ?? null).toBeNull();
    expect(await saveStages(hm, role.id, withSuggestion(definition, 2, uuidv7()))).toMatchObject({ ok: true, data: { droppedSuggestions: [definition.stages[2].id] } });
    expect((await getRole(hm, role.id))!.role.currentVersion.definition.stages[2].suggestedTemplateId ?? null).toBeNull();
  });

  it("INV-9: the stages event holds ids and counts only", async () => {
    const { hm, role, definition } = await setup();
    await saveStages(hm, role.id, withSuggestion(definition, 1, NEXT_STEP.id));
    const event = (await auditEvents()).filter((e) => e.action === "role.stages_changed").at(-1)!;
    expect(nonIdDetails(event.details as Record<string, unknown>, new Set())).toEqual([]);
  });
});

describe("E09-REQ-24, 25: a move offers the suggestion and sends nothing", () => {
  beforeEach(resetDatabase);

  it("moving to a stage with a suggestion records no message; the application's own stages carry the suggestion for the offer", async () => {
    const { hm, role, sam, definition } = await setup();
    await saveStages(hm, role.id, withSuggestion(definition, 1, NEXT_STEP.id));
    const kim = await addCandidateOk(hm, role.id, { name: "Kim Lee", email: "kim@example.org" });
    const own = (await getApplication(hm, kim, role.id))!.roleStages;
    expect(own[1].suggestedTemplateId).toBe(NEXT_STEP.id);
    expect((await getApplication(hm, sam, role.id))!.roleStages[1].suggestedTemplateId).toBe(NEXT_STEP.id);
    expect(await moveStage(hm, kim, { stageId: own[1].id })).toMatchObject({ ok: true });
    expect(await getDb().select().from(message).where(eq(message.applicationId, kim))).toHaveLength(0);
  });

  it("a suggestion added after an application arrived still applies to it; clearing it removes it", async () => {
    const { hm, role, sam, definition } = await setup();
    await saveStages(hm, role.id, withSuggestion(definition, 1, NEXT_STEP.id));
    expect((await getApplication(hm, sam, role.id))!.roleStages[1].suggestedTemplateId).toBe(NEXT_STEP.id);
    await saveStages(hm, role.id, withSuggestion(definition, 1, null));
    expect((await getApplication(hm, sam, role.id))!.roleStages[1].suggestedTemplateId ?? null).toBeNull();
  });
});
