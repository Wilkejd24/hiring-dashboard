// The migration that adds the check-ins to the starter template.

import { eq, sql } from "drizzle-orm";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { onboardingTask, onboardingTemplate, onboardingTemplateTask } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { resetDatabase } from "./helpers";
import { setup, hire, setUpFile } from "./check-ins-setup";

const request = vi.hoisted(() => ({ cookie: "" }));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

setUpFile();

describe("migration 0076 and the starter template", () => {
  const data = () => readFileSync(path.resolve(__dirname, "../../db/migrations/0076_check_ins.sql"), "utf8").split("--> statement-breakpoint").at(-1)!;
  const run = () => getDb().execute(sql.raw(data()));
  const tasks = async (templateId = STARTER_TEMPLATE_ID) =>
    (await getDb().select().from(onboardingTemplateTask).where(eq(onboardingTemplateTask.templateId, templateId)))
      .sort((a, b) => a.dueDay - b.dueDay || a.position - b.position);
  const titles = async () => (await tasks()).map((t) => t.title);
  /** The template as migration 0029 left it. */
  const before = () => getDb().delete(onboardingTemplateTask).where(sql`${onboardingTemplateTask.dueDay} in (60, 90)`);

  it("adds both after the 30-day one, with its owner, and only once", async () => {
    await setup();
    await before();
    await run();
    expect((await tasks()).slice(-3).map((t) => [t.title, t.dueDay, t.assigneeKind, t.details])).toEqual([
      ["30-day check-in", 30, "hiring_manager", null],
      ["60-day check-in", 60, "hiring_manager", "Ask what is going well, what is hard, and what they need."],
      ["90-day check-in", 90, "hiring_manager", "Ask what is going well, what is hard, and what they need."],
    ]);
    await run();
    expect(await tasks()).toHaveLength(10);
  });

  it("takes the owner the 30-day one was given", async () => {
    const { sami } = await setup();
    await before();
    await getDb().update(onboardingTemplateTask).set({ assigneeKind: "user", assigneeUserId: sami.userId }).where(eq(onboardingTemplateTask.title, "30-day check-in"));
    await run();
    expect((await tasks()).filter((t) => t.dueDay > 30).map((t) => [t.assigneeKind, t.assigneeUserId])).toEqual([
      ["user", sami.userId],
      ["user", sami.userId],
    ]);
  });

  it("leaves an edited template alone: a title or a day already used, or no 30-day check-in", async () => {
    await setup();
    await before();
    await getDb().update(onboardingTemplateTask).set({ title: "Coffee", dueDay: 60 }).where(eq(onboardingTemplateTask.title, "First-day welcome"));
    await getDb().update(onboardingTemplateTask).set({ title: "90-Day Check-in" }).where(eq(onboardingTemplateTask.title, "Church email account"));
    await run();
    expect(await titles()).not.toContain("60-day check-in");
    expect(await titles()).not.toContain("90-day check-in");

    await resetDatabase();
    await before();
    await getDb().delete(onboardingTemplateTask).where(eq(onboardingTemplateTask.title, "30-day check-in"));
    await run();
    expect(await tasks()).toHaveLength(7);
  });

  it("does nothing with no template at all, and touches no other template or onboarding", async () => {
    const { admin, roleId } = await setup();
    await before();
    const other = "0193c000-0000-7000-8000-00000000abcd";
    await getDb().insert(onboardingTemplate).values({ id: other, name: "Interns" });
    await getDb().insert(onboardingTemplateTask).values({ id: "0193c000-0000-7000-8000-00000000abce", templateId: other, position: 1, title: "30-day check-in", assigneeKind: "hiring_manager", dueDay: 30 });
    await hire(admin, roleId, "Sol Soon");
    const running = (await getDb().select().from(onboardingTask)).length;
    await run();
    expect(await tasks(other)).toHaveLength(1);
    expect(await getDb().select().from(onboardingTask)).toHaveLength(running);

    await resetDatabase();
    await getDb().delete(onboardingTemplateTask);
    await getDb().delete(onboardingTemplate);
    await run();
    expect(await getDb().select().from(onboardingTemplateTask)).toEqual([]);
  });
});
