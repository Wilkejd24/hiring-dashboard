// Shared setup for the onboarding template tests.

import { eq } from "drizzle-orm";
import { beforeEach } from "vitest";

/**
 * Epic 8, story 8.3 (E08-REQ-14..21, 54, 58, INV-9): the onboarding checklist
 * templates under Settings → Onboarding.
 */

export const { isAccessRefused } = await import("@/data/access");

export const access = { ...(await import("@/data/access/onboarding-templates")), ...(await import("@/data/access/onboarding-company-files")), ...(await import("@/data/access/good-to-know")) };

export const { can } = await import("@/data/identity/permissions");

export const { settingsFor } = await import("@/components/menu/settings-list");

export const model = await import("@/data/hiring/onboarding-template-model");

export const { companyFile, onboardingTemplate, onboardingTemplateTask } = await import("@/data/hiring/schema");

export const { getDb } = await import("@/data/platform/db");

export const { memoryFileStore, setFileStoreForTests } = await import("@/data/platform/files");

export const { accessFor, actorFor, addUser, auditEvents, nonIdDetails, ownerDb, resetDatabase } = await import("./helpers");

export const ENUMS = new Set(["onboarding.manage", "renamed", "retired", "restored", "task_added", "task_updated", "task_removed", "task_moved", "application/pdf"]);

export const enc = (s: string) => new TextEncoder().encode(s);

export const PDF = enc("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");

export async function setup() {
  const hm = actorFor(await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "ada@example.org", name: "Ada Admin", appRole: "admin" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const staffRow = await addUser({ email: "pat@example.org", name: "Pat Staff", appRole: "interviewer" });
  return { hm, admin, chad, staffId: staffRow.id };
}

export const TASK = { title: "Order a name badge", details: "From the office.", assigneeKind: "hiring_manager", dueDay: -5, onlyIfMinors: false };

export const templateEvents = async () => (await auditEvents()).filter((e) => e.action.startsWith("onboarding."));

export const tasksOf = async (templateId: string) => (await getDb().select().from(onboardingTemplateTask).where(eq(onboardingTemplateTask.templateId, templateId))).sort(model.compareTemplateTasks);

export async function newTemplate(hm: Awaited<ReturnType<typeof setup>>["hm"], name = "Youth staff") {
  const created = await access.createOnboardingTemplate(hm, { name });
  if (!created.ok) throw new Error(JSON.stringify(created));
  return created.data.id;
}

export function suiteHooks() {
  beforeEach(async () => {
    await resetDatabase();
    setFileStoreForTests(memoryFileStore());
  });
}
