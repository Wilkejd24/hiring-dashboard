"use server";

// Server actions that add, edit, archive and delete a candidate.

import { redirect } from "next/navigation";
import { addCandidate, archiveCandidate, deleteCandidate, unarchiveCandidate, updateApplicant, type CandidateArchived, type CandidateDeleted } from "@/data/access/candidates";
import { uploadDocument } from "@/data/access/documents";
import { extractDocumentText } from "@/data/access/text-extraction";
import { checkDocumentFile } from "@/data/core/document-types";
import { fieldErrors } from "@/data/core/errors";
import { fail, type ActionResult } from "@/data/core/result";
import { candidateSchema } from "@/data/hiring/candidates";
import { runAfterResponse } from "@/data/http/after-response";
import { text } from "./form-values";
import { bare, guarded, revalidateHiring, type FormState } from "../../../data/access/hiring-action-guard";
import { actor } from "@/data/access/staff-actor";

export type AddCandidateState = ActionResult<{
  samePerson: { name: string; otherRoles: string[] } | null;
}> | null;

/**
 * The resume chosen on Add candidate, or null when the field was left empty.
 * An empty file input still arrives as a zero-byte file (with a placeholder
 * name), so zero bytes means none; the browser's pre-check refuses a chosen empty file.
 */
function resumeFrom(formData: FormData): File | null {
  const value = formData.get("resume");
  return value instanceof File && value.size > 0 ? value : null;
}

/**
 * E02-REQ-10..13, 40: + Add candidate. A matching email first returns the
 * Same person notice; a created or duplicate application opens its profile.
 * E02-REQ-11, E02-UX-50: a resume is checked before anything is saved (a
 * refused type or size is a field error) and becomes the new application's
 * first document. If storage then refuses it, the profile opens with an
 * upload-failed notice; the candidate stays added.
 */
export async function addCandidateAction(
  _previous: AddCandidateState,
  formData: FormData,
): Promise<AddCandidateState> {
  const roleId = text(formData, "roleId") ?? "";
  const who = await actor();
  const input = {
    name: text(formData, "name") ?? "",
    email: text(formData, "email"),
    phone: text(formData, "phone"),
    source: text(formData, "source"),
    confirmSamePerson: text(formData, "confirmSamePerson") === "true",
  };

  const file = resumeFrom(formData);
  let resume: { name: string; bytes: Uint8Array } | null = null;
  if (file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = checkDocumentFile(file.name, file.size, bytes);
    if (!check.ok) {
      const parsed = candidateSchema.safeParse(input);
      const fields = parsed.success ? {} : fieldErrors(parsed.error);
      return fail("invalid_input", "Check the highlighted fields.", { ...fields, resume: check.message });
    }
    resume = { name: file.name, bytes };
  }

  const result = await guarded(() => addCandidate(who, roleId, input));
  if (!result.ok) return result;
  const outcome = result.data;
  if (outcome.status === "same_person") {
    return {
      ok: true,
      data: {
        samePerson: {
          name: outcome.personName,
          otherRoles: outcome.otherRoles,
        },
      },
    };
  }
  revalidateHiring();
  if (outcome.status === "duplicate")
    redirect(
      `/roles/${outcome.roleId}/applications/${outcome.applicationId}?notice=duplicate${resume ? "&resume=not_attached" : ""}`,
    );

  let notice = "";
  if (resume) {
    const upload = await guarded(() => uploadDocument(who, outcome.applicationId, resume));
    if (!upload.ok) notice = "?notice=upload_failed";
    else {
      // Story 2.5: the resume's text is read after the answer, as for any upload (AD-17).
      const { documentId } = upload.data;
      runAfterResponse(() => extractDocumentText(documentId));
    }
  }
  redirect(`/roles/${outcome.roleId}/applications/${outcome.applicationId}${notice}`);
}

/** E02-REQ-51, 52: the profile's Edit details dialog. */
export async function updateApplicantAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const applicationId = text(formData, "applicationId") ?? "";
  const who = await actor();
  const result = await guarded(() =>
    updateApplicant(who, applicationId, {
      name: text(formData, "name") ?? "",
      email: text(formData, "email"),
      phone: text(formData, "phone"),
      source: text(formData, "source"),
    }),
  );
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** Story 6.11 (E06-REQ-28, 31): archives or unarchives the candidate (the person and all their applications). */
export async function setArchivedAction(applicationId: string, archived: boolean): Promise<ActionResult<CandidateArchived>> {
  const who = await actor();
  const result = await guarded(() => (archived ? archiveCandidate(who, applicationId) : unarchiveCandidate(who, applicationId)));
  if (result.ok) revalidateHiring();
  return result;
}

/** Story 6.11 part 2 (E06-REQ-34): deletes the candidate permanently once their name is typed (admin only). */
export async function deleteCandidateAction(applicationId: string, confirmName: string): Promise<ActionResult<CandidateDeleted>> {
  const who = await actor();
  const result = await guarded(() => deleteCandidate(who, applicationId, { confirmName }));
  if (result.ok) revalidateHiring();
  return result;
}
