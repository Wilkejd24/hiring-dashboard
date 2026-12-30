// Story 26.9: only the steps that fit, and the church's own list.

import { readFileSync } from "node:fs";
import { asc, eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getOnboarding } from "@/data/access/onboarding-reads";
import { startOnboarding } from "@/data/access/onboarding";
import { createOnboardingTemplate } from "@/data/access/onboarding-templates";
import { planSteps, type FitAnswers } from "@/data/hiring/onboarding-fits";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { onboardingTemplateTask } from "@/data/hiring/schema";
import { STARTING_LIST_ID, STARTING_STEPS } from "@/data/hiring/starting-list";
import { ownerDb, resetDatabase } from "./helpers";
import { hiredSomeone } from "./onboarding-helpers";

/** The list as the migration seeds it; the reset empties the templates and puts only the first one back. */
async function seedList() {
  for (const statement of readFileSync("db/migrations/0097_starting_list.sql", "utf8").split("--> statement-breakpoint")) {
    if (/^(--[^\n]*\n)*\s*(INSERT|UPDATE)/.test(statement.trim())) await ownerDb().execute(sql.raw(statement));
  }
}

const rows = () => ownerDb().select().from(onboardingTemplateTask).where(eq(onboardingTemplateTask.templateId, STARTING_LIST_ID)).orderBy(asc(onboardingTemplateTask.position));

const answers = (patch: Partial<FitAnswers> = {}): FitAnswers => ({ employment: "employee", fullTime: true, pastor: false, needs: ["keys", "computer"], ...patch });

beforeEach(async () => {
  await resetDatabase();
  await seedList();
});

describe("the church's own list", () => {
  it("is seeded as the module says", async () => {
    expect((await rows()).map(({ id, position, title, details, assigneeKind, hireTaskKind, dueDay, onlyIfMinors, onlyFor }) => ({ id, position, title, details, assigneeKind, hireTaskKind, dueDay, onlyIfMinors, onlyFor }))).toEqual(STARTING_STEPS);
  });

  it.each([
    ["an employee", answers(), ["Send the W-9", "Housing allowance settled", "Order a charge card"], ["Insurance enrollment", "Check their I-9 documents"]],
    ["a part-time contractor", answers({ employment: "contractor", fullTime: false, needs: [] }), ["Insurance enrollment", "Check their I-9 documents", "Get keys and fob ready"], ["Send the W-9"]],
    ["a pastor with an office and a card", answers({ pastor: true, needs: ["office", "charge_card", "amazon"] }), ["Send the W-9", "Order or set up a computer or iPad"], ["Housing allowance settled", "Name and title on the door", "Hand over the charge card", "Accounts the role needs, such as Amazon"]],
  ])("gives %s the steps that fit and no others", (_, a, out, included) => {
    const titles = planSteps(STARTING_STEPS, a, false).kept.map((s) => s.title);
    for (const title of out) expect(titles).not.toContain(title);
    for (const title of included) expect(titles).toContain(title);
  });
});

describe("starting from it", () => {
  it("makes exactly the number the dialog says, and keeps the answers", async () => {
    const { manager, applicationId: appId } = await hiredSomeone();
    expect((await startOnboarding(manager, appId, { templateId: STARTING_LIST_ID })).ok).toBe(false);
    const before = (await getOnboarding(manager, appId))!;
    const listed = before.templates.find((t) => t.id === STARTING_LIST_ID)!.steps;
    const plan = planSteps(listed, answers(), before.worksWithMinors);
    const result = await startOnboarding(manager, appId, { templateId: STARTING_LIST_ID, fits: answers() });
    expect(result).toMatchObject({ ok: true, data: { taskCount: plan.kept.length + (plan.addCheck ? 1 : 0), leftOut: plan.leftOut.length } });
    const view = (await getOnboarding(manager, appId))!;
    expect(view.fits).toEqual(answers());
    expect(view.tasks.map((t) => t.title).sort()).toEqual(plan.kept.map((s) => s.title).sort());
  });

  it("asks nothing for a template without any 'only for'", async () => {
    const { manager, applicationId: appId } = await hiredSomeone();
    expect((await startOnboarding(manager, appId, { templateId: STARTER_TEMPLATE_ID, fits: answers() })).ok).toBe(true);
    expect((await getOnboarding(manager, appId))!.fits).toBeNull();
  });
});

describe("copying a template", () => {
  it("keeps who each step is only for", async () => {
    const { manager } = await hiredSomeone();
    const copy = await createOnboardingTemplate(manager, { name: "Copy of it", copyFromId: STARTING_LIST_ID });
    if (!copy.ok) throw new Error(copy.error.message);
    const kept = await ownerDb().select({ onlyFor: onboardingTemplateTask.onlyFor }).from(onboardingTemplateTask).where(eq(onboardingTemplateTask.templateId, copy.data.id)).orderBy(asc(onboardingTemplateTask.position));
    expect(kept.map((k) => k.onlyFor)).toEqual(STARTING_STEPS.map((s) => s.onlyFor));
  });
});
