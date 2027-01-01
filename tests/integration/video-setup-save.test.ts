// Role setup: a video question is saved, reordered and removed, and a role without one is stored as before.

import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { saveSteps } from "@/data/access/steps";
import { roleSetupVersion } from "@/data/hiring/schema";
import { formQuestionsOf, sameDefinition } from "@/data/hiring/setup-definition";
import { getDb } from "@/data/platform/db";
import { openRole } from "./helpers";
import { formQuestions, people, suiteHooks } from "./steps-setup";
import { videoQuestion } from "./video-setup";

suiteHooks();

const versionsOf = (roleId: string) => getDb().select().from(roleSetupVersion).where(eq(roleSetupVersion.roleId, roleId)).orderBy(asc(roleSetupVersion.version));
const current = async (roleId: string) => (await versionsOf(roleId)).at(-1)!.definition;

describe("asking for videos in role setup", () => {
  it("saves, reorders and removes video questions, more than one to a role", async () => {
    const { hm } = await people();
    const role = await openRole(hm, "Worship Director");
    const [words] = formQuestions();
    const leading = videoQuestion({ label: "Videos of you leading worship", maxVideos: 5 });
    const teaching = videoQuestion({ label: "Videos of you teaching", required: false });
    expect((await saveSteps(hm, role.id, { candidateSteps: [], formQuestions: [words, leading, teaching] })).ok).toBe(true);
    expect(formQuestionsOf(await current(role.id))).toStrictEqual([words, leading, teaching]);
    expect((await saveSteps(hm, role.id, { candidateSteps: [], formQuestions: [teaching, words, leading] })).ok).toBe(true);
    expect(formQuestionsOf(await current(role.id)).map((q) => q.id)).toEqual([teaching.id, words.id, leading.id]);
    expect((await saveSteps(hm, role.id, { candidateSteps: [], formQuestions: [words] })).ok).toBe(true);
    expect(formQuestionsOf(await current(role.id))).toStrictEqual([words]);
  });

  it("stores a role that asks for no videos exactly as before, and saving it again makes no version", async () => {
    const { hm } = await people();
    const role = await openRole(hm, "Youth Pastor");
    const form = formQuestions();
    expect((await saveSteps(hm, role.id, { candidateSteps: [], formQuestions: form })).ok).toBe(true);
    const before = await versionsOf(role.id);
    const definition = before.at(-1)!.definition;
    for (const question of definition.formQuestions!) expect(Object.keys(question).sort()).toEqual(["help", "id", "label", "required"]);
    expect(await saveSteps(hm, role.id, { candidateSteps: [], formQuestions: form })).toMatchObject({ ok: true, data: { changed: false } });
    expect(await versionsOf(role.id)).toStrictEqual(before);
    expect(sameDefinition(definition, { ...definition, formQuestions: form })).toBe(true);
    // A video question is a difference.
    expect(sameDefinition(definition, { ...definition, formQuestions: [...form, videoQuestion()] })).toBe(false);
  });

  it("refuses more than five, a number on a words question, and counts toward the limit of questions", async () => {
    const { hm } = await people();
    const role = await openRole(hm, "Youth Pastor");
    const save = (form: unknown[]) => saveSteps(hm, role.id, { candidateSteps: [], formQuestions: form as never });
    expect(await save([videoQuestion({ maxVideos: 6 })])).toMatchObject({ ok: false, error: { fields: { "formQuestions.0.maxVideos": "Ask for at most 5 videos." } } });
    expect(await save([{ ...formQuestions()[0], maxVideos: 2 }])).toMatchObject({ ok: false });
    expect(await save(Array.from({ length: 11 }, () => videoQuestion()))).toMatchObject({ ok: false, error: { fields: { formQuestions: "The form can have at most 10 questions." } } });
  });
});
