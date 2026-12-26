import * as z from "zod";
import { fieldErrors, isUniqueViolation } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { activeStaffTx } from "@/data/hiring/interview-staff";
import { DUPLICATE_TEMPLATE_NAME, interviewTemplateSchema, type InterviewTemplate } from "@/data/hiring/interview-template-model";
import { deleteInterviewTemplateTx, listInterviewTemplatesTx, saveInterviewTemplateTx } from "@/data/hiring/interview-templates";
import { getDb } from "@/data/platform/db";
import { assertAccess, withAccess, type Actor } from "./index";
import { permissionFirst } from "./roles";

/**
 * Interview templates in Settings (Epic 16 story 6): `role.manage` (hiring
 * manager, admin). Church setup, not applicant data, so a read records no
 * allowed event. Events `interview_template.saved` and `.deleted` carry ids
 * and counts only.
 */

export const TEMPLATE_GONE = "This template isn't available. Reload the page.";
const PERMISSION = "role.manage" as const;

export async function getInterviewTemplates(actor: Actor | null): Promise<{ templates: InterviewTemplate[]; staff: { id: string; name: string }[] }> {
  await assertAccess(actor, { permission: PERMISSION, action: "interview_template.listed", record: { type: "interview_template" } });
  return getDb().transaction(async (tx) => ({
    templates: await listInterviewTemplatesTx(tx),
    staff: (await activeStaffTx(tx)).map((s) => ({ id: s.id, name: s.name })),
  }));
}

export async function saveInterviewTemplate(actor: Actor | null, id: string | null, raw: unknown): Promise<ActionResult<{ templateId: string }>> {
  const refused = await permissionFirst<{ templateId: string }>(actor, PERMISSION, "interview_template.saved", { type: "interview_template", id: id ?? undefined });
  if (refused) return refused;
  if (id !== null && !z.uuid().safeParse(id).success) return fail("not_found", TEMPLATE_GONE);
  const parsed = interviewTemplateSchema.safeParse(raw);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  const badInterviewers = () => fail<{ templateId: string }>("invalid_input", "Check the highlighted fields.", { interviewerIds: "Choose interviewers from the list." });
  try {
    let inactive = false;
    const saved = await withAccess<{ templateId: string; interviewerCount: number } | null>(
      actor,
      { permission: PERMISSION, action: "interview_template.saved", record: { type: "interview_template", id: (r) => r.templateId }, details: (r) => ({ interviewerCount: r.interviewerCount }) },
      async (tx, a) => {
        const result = await saveInterviewTemplateTx(tx, id, parsed.data, a.userId);
        if (result !== "interviewers") return result;
        inactive = true;
        return null;
      },
    );
    if (inactive) return badInterviewers();
    return saved ? ok({ templateId: saved.templateId }) : fail("not_found", TEMPLATE_GONE);
  } catch (error) {
    if (isUniqueViolation(error)) return fail("invalid_input", "Check the highlighted fields.", { name: DUPLICATE_TEMPLATE_NAME });
    throw error;
  }
}

export async function deleteInterviewTemplate(actor: Actor | null, id: string): Promise<ActionResult<{ deleted: true }>> {
  const refused = await permissionFirst<{ deleted: true }>(actor, PERMISSION, "interview_template.deleted", { type: "interview_template", id });
  if (refused) return refused;
  if (!z.uuid().safeParse(id).success) return fail("not_found", TEMPLATE_GONE);
  const gone = await withAccess<{ deleted: true } | null>(
    actor,
    { permission: PERMISSION, action: "interview_template.deleted", record: { type: "interview_template", id } },
    async (tx) => ((await deleteInterviewTemplateTx(tx, id)) ? { deleted: true as const } : null),
  );
  return gone ? ok(gone) : fail("not_found", TEMPLATE_GONE);
}
