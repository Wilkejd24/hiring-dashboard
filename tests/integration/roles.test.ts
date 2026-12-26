// Creating a role and editing its stages.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { archiveCandidate, getApplication } from "@/data/access/candidates";
import { createRole, getRole, listRoles, saveStages } from "@/data/access/roles";
import { application, role } from "@/data/hiring/schema";
import { DEFAULT_STAGE_NAMES, type SetupDefinition } from "@/data/hiring/setup-definition";
import { getDb } from "@/data/platform/db";
import { v7 as uuidv7 } from "uuid";
import { addCandidateOk, auditEvents, openRole } from "./helpers";
import { people, versions, current, withStages, decline, moveTo, suiteHooks } from "./roles-setup";

describe("roles", () => {
  suiteHooks();

  it("E02-REQ-01, 02, 04: creates a Draft role with both flags and an unlocked v1 of the six default stages", async () => {
    const { hm } = await people();
    const result = await createRole(hm, { title: "  Youth Pastor ", worksWithMinors: true });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({ title: "Youth Pastor", status: "draft", worksWithMinors: true, openedAt: null });
    const [v1] = await versions(result.data.id);
    expect(v1).toMatchObject({ version: 1, lockedAt: null });
    expect(v1.definition.formatVersion).toBe(1);
    expect(v1.definition.stages.map((s) => s.name)).toEqual([...DEFAULT_STAGE_NAMES]);
    const created = (await auditEvents()).filter((e) => e.action === "role.created");
    expect(created).toEqual([
      expect.objectContaining({ actorUserId: hm.userId, outcome: "allowed", recordType: "role", recordId: result.data.id }),
    ]);
    expect(created[0].details).toMatchObject({ status: "draft", worksWithMinors: true, setupVersion: 1, stageCount: 6 });
  });

  it("an empty title is a field error: nothing saved, no event", async () => {
    const { hm } = await people();
    const result = await createRole(hm, { title: "   ", worksWithMinors: false });
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { title: "Enter a title." } } });
    expect(await getDb().select().from(role)).toHaveLength(0);
    expect(await auditEvents()).toHaveLength(0);
  });

  it("E02-REQ-05: Draft stage edits (rename, add, remove, reorder) save in order into v1, no new version", async () => {
    const { hm } = await people();
    const created = await createRole(hm, { title: "Youth Pastor", worksWithMinors: false });
    if (!created.ok) throw new Error("create failed");
    const id = created.data.id;
    const def = await current(id);
    const [applied, interview, review, committee, vote, consistory] = def.stages;
    const reference = { id: uuidv7(), name: "Reference check" };
    const next = withStages(def, [
      applied,
      { ...interview, name: "First interview" },
      reference,
      consistory,
      vote,
      review,
      // committee interview removed
    ]);
    expect(await saveStages(hm, id, next)).toMatchObject({ ok: true, data: { changed: true, version: { version: 1 } } });
    const all = await versions(id);
    expect(all).toHaveLength(1);
    expect(all[0].lockedAt).toBeNull();
    expect(all[0].definition.stages.map((s) => s.name)).toEqual([
      "Applied",
      "First interview",
      "Reference check",
      "Consistory vote",
      "Committee vote",
      "Committee review",
    ]);
    expect(all[0].definition.stages.find((s) => s.name === "First interview")!.id).toBe(interview.id);
    expect(all[0].definition.stages.some((s) => s.id === committee.id)).toBe(false);
    const events = (await auditEvents()).filter((e) => e.action === "role.stages_changed");
    expect(events).toHaveLength(1);
    expect(events[0].details).toMatchObject({ fromVersion: 1, toVersion: 1, stageCount: 6 });
  });

  it("E02-REQ-05: empty or duplicate (any case) names, no stages and more than 20 stages are refused", async () => {
    const { hm } = await people();
    const created = await createRole(hm, { title: "Youth Pastor", worksWithMinors: false });
    if (!created.ok) throw new Error("create failed");
    const id = created.data.id;
    const def = await current(id);
    const cases: SetupDefinition[] = [
      withStages(def, [{ ...def.stages[0], name: "  " }, ...def.stages.slice(1)]),
      withStages(def, [...def.stages, { id: uuidv7(), name: "applied" }]),
      withStages(def, []),
      withStages(def, Array.from({ length: 21 }, (_, i) => ({ id: uuidv7(), name: `Stage ${i + 1}` }))),
    ];
    for (const bad of cases) {
      const result = await saveStages(hm, id, bad);
      expect(result).toMatchObject({ ok: false, error: { code: "invalid_stages" } });
    }
    const duplicate = await saveStages(hm, id, cases[1]);
    expect(duplicate).toMatchObject({ ok: false, error: { message: 'There is already a stage called "applied".' } });
    expect((await current(id)).stages).toEqual(def.stages);
    expect((await auditEvents()).filter((e) => e.action === "role.stages_changed")).toHaveLength(0);
  });

  it("E02-REQ-06, 08, 07: opening locks v1; a later stage change inserts v2; applications keep the version they joined", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const [v1] = await versions(r.id);
    expect(v1.lockedAt).toBeInstanceOf(Date);
    const listed = (await listRoles(hm)).find((x) => x.id === r.id)!;
    expect(listed.openedAt).toEqual(v1.lockedAt);
    expect(listed.stageCounts).toEqual([]);

    const a = await addCandidateOk(hm, r.id, { name: "Ana Cruz" });
    const def = await current(r.id);
    const added = await saveStages(hm, r.id, withStages(def, [...def.stages, { id: uuidv7(), name: "Reference check" }]));
    expect(added).toMatchObject({ ok: true, data: { changed: true, previousVersion: 1, version: { version: 2 } } });
    const all = await versions(r.id);
    expect(all.map((v) => v.version)).toEqual([1, 2]);
    expect(all[1].lockedAt).toBeInstanceOf(Date);
    expect(all[0].definition.stages).toHaveLength(6);

    const b = await addCandidateOk(hm, r.id, { name: "Ben Hale" });
    const rows = await getDb().select().from(application).where(eq(application.roleId, r.id));
    const byId = new Map(rows.map((x) => [x.id, x]));
    expect(byId.get(a)).toMatchObject({ setupVersionId: all[0].id, stageId: all[0].definition.stages[0].id });
    expect(byId.get(b)).toMatchObject({ setupVersionId: all[1].id, stageId: all[1].definition.stages[0].id });
    const event = (await auditEvents()).filter((e) => e.action === "role.stages_changed").at(-1)!;
    expect(event.details).toMatchObject({ setupVersionId: all[1].id, fromVersion: 1, toVersion: 2, stageCount: 7 });

    // Saving the same stages again changes nothing.
    expect(await saveStages(hm, r.id, all[1].definition)).toMatchObject({ ok: true, data: { changed: false } });
    expect(await versions(r.id)).toHaveLength(2);
  });

  it("E02-REQ-09: removing a stage with open applications and no destination is refused; only ended ones: allowed", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const def = await current(r.id);
    const review = def.stages[2];
    const one = await addCandidateOk(hm, r.id, { name: "Ana Cruz" });
    const two = await addCandidateOk(hm, r.id, { name: "Ben Hale" });
    await moveTo(one, review.id);
    await moveTo(two, review.id);

    const without = withStages(def, def.stages.filter((s) => s.id !== review.id));
    const refused = await saveStages(hm, r.id, without);
    expect(refused).toMatchObject({
      ok: false,
      error: { code: "stage_in_use", message: `Can't remove "Committee review": 2 candidates are in it. Move them first.` },
    });
    expect(await versions(r.id)).toHaveLength(1);

    await decline(one);
    expect(await saveStages(hm, r.id, without)).toMatchObject({
      ok: false,
      error: { message: `Can't remove "Committee review": 1 candidate is in it. Move them first.` },
    });
    await decline(two);
    expect(await saveStages(hm, r.id, without)).toMatchObject({ ok: true, data: { version: { version: 2 } } });
  });

  it("E07-REQ-107: the refusal gives the archived count when archived candidates are in the stage", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const def = await current(r.id);
    const review = def.stages[2];
    const one = await addCandidateOk(hm, r.id, { name: "Ana Cruz" });
    const two = await addCandidateOk(hm, r.id, { name: "Ben Hale" });
    await moveTo(one, review.id);
    await moveTo(two, review.id);
    await archiveCandidate(hm, two);
    const refused = await saveStages(hm, r.id, withStages(def, def.stages.filter((s) => s.id !== review.id)));
    expect(refused).toMatchObject({
      ok: false,
      error: {
        code: "stage_in_use",
        message: `Can't remove "Committee review": 2 candidates are in it, 1 of them archived. Move them, or unarchive and move the archived one, first.`,
      },
    });
    const page = (await getRole(hm, r.id))!;
    expect(page.role.archivedByStage[review.id]).toBe(1);
  });

  it("newest stage name and removed stage name: everyone shows the current name; an ended application keeps its removed stage", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const def1 = await current(r.id);
    const interview = def1.stages[1];
    const committeeInterview = def1.stages[3];
    const inInterview = await addCandidateOk(hm, r.id, { name: "Ana Cruz" });
    const ended = await addCandidateOk(hm, r.id, { name: "Ben Hale" });
    await moveTo(inInterview, interview.id);
    await moveTo(ended, committeeInterview.id);
    await decline(ended);

    const renamed = def1.stages.filter((s) => s.id !== committeeInterview.id).map((s) => (s.id === interview.id ? { ...s, name: "First interview" } : s));
    expect(await saveStages(hm, r.id, withStages(def1, renamed))).toMatchObject({ ok: true, data: { version: { version: 2 } } });

    const page = (await getRole(hm, r.id))!;
    const label = (id: string) => page.applications.find((a) => a.id === id)!.stage;
    expect(label(inInterview)).toEqual({ stageId: interview.id, name: "First interview", removed: false });
    expect(label(ended)).toEqual({ stageId: committeeInterview.id, name: "Committee interview", removed: true });
    expect((await getApplication(hm, ended))!.stage).toMatchObject({ name: "Committee interview", removed: true });
  });
});
