"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actorFromSession } from "@/src/access";
import { addCandidate, archiveCandidate, deleteCandidate, unarchiveCandidate, updateApplicant, type CandidateArchived, type CandidateDeleted } from "@/src/access/candidates";
import { uploadDocument } from "@/src/access/documents";
import { extractDocumentText } from "@/src/access/text-extraction";
import { runAfterResponse } from "@/src/http/after-response";
import {
  declineApplication,
  moveStage,
  recordHire,
  recordWithdrawal,
  reopenApplication,
  setRating,
} from "@/src/access/moves";
import { markMentionsSeen } from "@/src/access/mentions";
import { editNote, replyToNote, writeNote } from "@/src/access/notes";
import {
  addOnboardingTask,
  cancelOnboarding,
  changeStartDate,
  completeOnboardingTask,
  editOnboardingTask,
  saveWelcomeDetails,
  skipOnboardingTask,
  startOnboarding,
} from "@/src/access/onboarding";
import { getHirePrep } from "@/src/access/onboarding-reads";
import { sendWelcome } from "@/src/access/onboarding-welcome-send";
import { editFeedback, recordFeedback, recordVote, type VoteSaved } from "@/src/access/committee";
import { AI_DRAFT_FAILED, draftWriteup, saveWriteup, type WriteupDraftTexts, type WriteupSaveResult } from "@/src/access/writeups";
import {
  changeRoleStatus,
  createRole,
  deleteDraftRole,
  saveStages,
  changeStage,
  updateRole,
  updateRolePublic,
} from "@/src/access/roles";
import { checkDocumentFile } from "@/src/core/document-types";
import { fieldErrors } from "@/src/core/errors";
import { fail, type ActionResult } from "@/src/core/result";
import type { StageChange } from "@/src/hiring/stage-changes";
import { candidateSchema } from "@/src/hiring/candidates";
import type { HirePrep } from "@/src/hiring/hire-start-date";
import { requireStaffSession } from "@/src/identity/session";
import { errorFields } from "@/src/core/log";

/** Form state for the hiring forms: null before the first submit. */
export type FormState<T = null> = ActionResult<T> | null;

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
};
const checked = (formData: FormData, key: string) =>
  formData.get(key) === "on" || formData.get(key) === "true";

async function actor() {
  return actorFromSession(await requireStaffSession());
}

/** Every hiring page reads from these records; refresh them all after a change. */
function revalidateHiring() {
  revalidatePath("/", "layout");
}

// A server-side failure (the database, not the connection): the request did reach us.
const SAVE_FAILED_MESSAGE = "Couldn't save just now. Try again in a moment.";

/**
 * E02-UX-99: an unexpected error from an access function becomes a form error,
 * so the dialog keeps what was typed. Only the access call is wrapped; Next's
 * redirect (thrown by redirect() and requireStaffSession) stays outside.
 */
async function guarded<T>(
  call: () => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  try {
    return await call();
  } catch (error) {
    console.error("hiring action failed", errorFields(error));
    return fail("save_failed", SAVE_FAILED_MESSAGE);
  }
}

/** Drops the payload: the forms only need ok or the error. */
function bare<T>(result: ActionResult<T>): FormState {
  return result.ok ? { ok: true, data: null } : result;
}

/** E02-REQ-01, 02: + New role → Create draft, then the role's Setup tab (E02-UX-04). */
export async function createRoleAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() =>
    createRole(who, {
      title: text(formData, "title") ?? "",
      worksWithMinors: checked(formData, "worksWithMinors"),
    }),
  );
  if (!result.ok) return result;
  revalidateHiring();
  redirect(`/roles/${result.data.id}/setup`);
}

/**
 * Deletes a Draft role. No revalidation: the dialog refreshes or leaves the
 * page itself, so a draft's own page never flashes "Not available".
 */
export async function deleteDraftRoleAction(roleId: string): Promise<ActionResult<null>> {
  const who = await actor();
  return guarded(() => deleteDraftRole(who, String(roleId)));
}

/** Role details: title and flags (E02-UX-19b). */
export async function updateRoleAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const roleId = text(formData, "roleId") ?? "";
  const who = await actor();
  const result = await guarded(() =>
    updateRole(who, roleId, {
      title: text(formData, "title") ?? "",
      worksWithMinors: checked(formData, "worksWithMinors"),
    }),
  );
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** E04-REQ-01: the Setup tab's "Online applications" card. */
export async function updateRolePublicAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const roleId = text(formData, "roleId") ?? "";
  const who = await actor();
  const result = await guarded(() =>
    updateRolePublic(who, roleId, {
      publicDescription: text(formData, "publicDescription") ?? "",
      takesApplications: checked(formData, "takesApplications"),
      department: text(formData, "department") ?? "",
      location: text(formData, "location") ?? "",
      employmentType: text(formData, "employmentType") ?? "",
      listingHook: text(formData, "listingHook") ?? "",
      cardPhoto: text(formData, "cardPhoto") ?? "",
      applyBy: text(formData, "applyBy") ?? "",
      payMin: text(formData, "payMin") ?? "",
      payMax: text(formData, "payMax") ?? "",
      payUnit: text(formData, "payUnit") ?? "",
    }),
  );
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** E02-REQ-03, 41, 46: the role status menu and its dialogs. */
export async function changeRoleStatusAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const roleId = text(formData, "roleId") ?? "";
  const who = await actor();
  const result = await guarded(() =>
    changeRoleStatus(who, roleId, {
      to: text(formData, "to"),
      attachmentCount: text(formData, "attachmentCount"),
      declineReason: text(formData, "declineReason"),
    }),
  );
  if (result.ok) revalidateHiring();
  return bare(result);
}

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

/** E02-REQ-21: the Notes card's Save note. `mentions` are the people named with "@" (Epic 16 story 7). */
export async function writeNoteAction(applicationId: string, body: string, mentions: string[] = []): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => writeNote(who, applicationId, { body, mentions }));
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** Epic 16 story 7: a reply under a note. */
export async function replyToNoteAction(noteId: string, body: string, mentions: string[] = []): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => replyToNote(who, noteId, { body, mentions }));
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** E02-REQ-23, 24: Save on the author's own note or reply. */
export async function editNoteAction(noteId: string, body: string, mentions: string[] = []): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => editNote(who, noteId, { body, mentions }));
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** Epic 16 story 7: the profile was opened, so the user's mentions there are done. */
export async function markMentionsSeenAction(applicationId: string): Promise<void> {
  const who = await actor();
  try {
    await markMentionsSeen(who, applicationId);
  } catch (error) {
    console.error("mentions.seen_failed", errorFields(error));
  }
}

export type WriteupResult = ActionResult<WriteupSaveResult>;

/**
 * E03-REQ-01..05: the Writeup card's Save. Unlike the note actions it keeps
 * the refusal's `details`: on `conflict` they carry the newer writeup.
 */
export async function saveWriteupAction(
  applicationId: string,
  input: { summary: string; strengths: string; concerns: string; questions: string; baseVersion: number; draftedWithAi?: boolean },
): Promise<WriteupResult> {
  const who = await actor();
  const result = await guarded(() => saveWriteup(who, applicationId, input));
  // Also on an unchanged result: a retried save may have committed earlier, so the page reloads the stored version.
  if (result.ok) revalidateHiring();
  return result;
}

export type WriteupDraftResult = ActionResult<WriteupDraftTexts>;

/**
 * E03-REQ-08..13: Draft with AI. Returns the four texts for the editor;
 * nothing is stored or revalidated. Save then carries `draftedWithAi`.
 */
export async function draftWriteupAction(applicationId: string): Promise<WriteupDraftResult> {
  const who = await actor();
  try {
    return await draftWriteup(who, applicationId);
  } catch (error) {
    console.error("writeup draft action failed", errorFields(error));
    return fail("ai_failed", AI_DRAFT_FAILED);
  }
}

/** E02-REQ-25, E02-UX-57, 58: one click sets the rating; null clears it. */
export async function setRatingAction(applicationId: string, rating: string | null, note = "", { keepOrder = false } = {}): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => setRating(who, applicationId, { rating, note }));
  // Story 17.3: a list sorted by rating keeps its order until the next refresh, so the row doesn't jump away.
  if (result.ok && !keepOrder) revalidateHiring();
  return bare(result);
}

export type MoveKind = "stage" | "decline" | "withdrew" | "hire" | "reopen";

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

/** E02-REQ-27..31, 48, 54..56, E02-UX-68: every item of the Move menu and Reopen… goes through one reason dialog. */
export async function moveAction(
  applicationId: string,
  input: { kind: MoveKind; stageId?: string; fromStageId?: string; reason: string; startDate?: string },
): Promise<FormState> {
  const who = await actor();
  const reason = { reason: input.reason };
  const result = await guarded<unknown>(() => {
    switch (input.kind) {
      case "stage":
        return moveStage(who, applicationId, { stageId: input.stageId, fromStageId: input.fromStageId, reason: input.reason });
      case "decline":
        return declineApplication(who, applicationId, reason);
      case "withdrew":
        return recordWithdrawal(who, applicationId, reason);
      case "hire":
        return recordHire(who, applicationId, { reason: input.reason, startDate: input.startDate });
      case "reopen":
        return reopenApplication(who, applicationId, reason);
      default:
        return Promise.resolve(fail("invalid_input", "Choose a move."));
    }
  });
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** E08-REQ-03, 04, 06: what the Hired dialog needs before it opens. */
export async function hirePrepAction(applicationId: string): Promise<ActionResult<HirePrep & { opensOnboarding: boolean }>> {
  const who = await actor();
  return guarded(() => getHirePrep(who, applicationId));
}

/** E08-REQ-07: ⋯ More → Change start date. */
export async function changeStartDateAction(applicationId: string, input: { startDate: string; reason: string }): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => changeStartDate(who, applicationId, input));
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** Epic 8 story 8.4: the Onboarding section's actions (E08-REQ-22..30). Each refreshes the profile. */
async function onboardingAction<T>(call: (who: Awaited<ReturnType<typeof actor>>) => Promise<ActionResult<T>>): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => call(who));
  if (result.ok) revalidateHiring();
  return bare(result);
}

export async function startOnboardingAction(applicationId: string, input: { templateId: string }): Promise<FormState> {
  return onboardingAction((who) => startOnboarding(who, applicationId, input));
}
export type ChecklistTaskForm = {
  title: string;
  details: string;
  assigneeKind: string;
  assigneeUserId: string;
  hireTaskKind: string;
  dueDate: string;
  /** Sent only when the file was changed in the dialog; null takes it off. */
  companyFileId?: string | null;
};
const taskInput = (i: ChecklistTaskForm) => ({ ...i, assigneeUserId: i.assigneeUserId || null, hireTaskKind: i.hireTaskKind || null });
export async function addOnboardingTaskAction(applicationId: string, input: ChecklistTaskForm): Promise<FormState> {
  return onboardingAction((who) => addOnboardingTask(who, applicationId, taskInput(input)));
}
export async function editOnboardingTaskAction(taskId: string, input: ChecklistTaskForm): Promise<FormState> {
  return onboardingAction((who) => editOnboardingTask(who, taskId, taskInput(input)));
}
export async function skipOnboardingTaskAction(taskId: string, input: { reason: string }): Promise<FormState> {
  return onboardingAction((who) => skipOnboardingTask(who, taskId, input));
}
export async function completeOnboardingTaskAction(taskId: string, input: { note?: string }): Promise<FormState> {
  return onboardingAction((who) => completeOnboardingTask(who, taskId, input));
}
export type WelcomeForm = {
  arrivalTime: string;
  place: string;
  contactUserId: string;
  bring: string;
  schedule: { time: string; title: string }[];
  note: string;
  noteFromUserId: string;
  buddyUserId: string;
  supervisorUserId: string;
};
export async function saveWelcomeDetailsAction(applicationId: string, input: WelcomeForm): Promise<FormState> {
  return onboardingAction((who) => saveWelcomeDetails(who, applicationId, input));
}
export async function sendWelcomeAction(applicationId: string): Promise<FormState> {
  return onboardingAction((who) => sendWelcome(who, applicationId));
}
export async function cancelOnboardingAction(applicationId: string, input: { reason: string }): Promise<FormState> {
  return onboardingAction((who) => cancelOnboarding(who, applicationId, input));
}

export type FeedbackForm = { receivedOn: string; source: string; body: string };

/** E03-REQ-37, 39, 40: the Committee card's Add feedback. */
export async function recordFeedbackAction(applicationId: string, input: FeedbackForm): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => recordFeedback(who, applicationId, input));
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** E03-REQ-41: Save on an edited feedback entry. */
export async function editFeedbackAction(feedbackId: string, input: FeedbackForm): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => editFeedback(who, feedbackId, input));
  if (result.ok) revalidateHiring();
  return bare(result);
}

export type VoteResult = ActionResult<VoteSaved>;

/** E03-REQ-42..50: Record or Correct a committee or consistory vote. The page then offers the next step (E03-REQ-47). */
export async function recordVoteAction(
  applicationId: string,
  input: { body: string; outcome: string; decidedOn: string; note: string; correctionReason: string },
): Promise<VoteResult> {
  const who = await actor();
  const result = await guarded(() => recordVote(who, applicationId, input));
  if (result.ok) revalidateHiring();
  return result;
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
