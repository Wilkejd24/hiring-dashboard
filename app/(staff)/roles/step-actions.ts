"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { recordStepForCandidate, type StaffStepPost } from "@/data/access/step-staff-record";
import { reopenStep, saveSteps, sendStep } from "@/data/access/steps";
import { extractDocumentText } from "@/data/access/text-extraction";
import { MAX_DOCUMENT_BYTES } from "@/data/core/document-types";
import { runAfterResponse } from "@/data/http/after-response";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { formQuestionsOf, stepsOf, type CandidateStep, type FormQuestion } from "@/data/hiring/setup-definition";
import { requireStaffSession } from "@/data/identity/session";

/** Server actions for candidate steps (story 4.3): the Setup tab's Steps editor and the profile's Steps card. */

// A server-side failure (the database, not the connection): the request did reach us.
const FAILED_MESSAGE = "Couldn't save just now. Try again in a moment.";

async function actor() {
  return actorFromSession(await requireStaffSession());
}

/** An unexpected error becomes a form error, so the editor keeps what was typed (E02-UX-99). */
async function guarded<T>(call: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await call();
  } catch (error) {
    console.error("step action failed", errorFields(error));
    return fail("save_failed", FAILED_MESSAGE);
  }
}

export type StepsSaveResult = ActionResult<{ version: number; changed: boolean; formQuestions: FormQuestion[]; candidateSteps: CandidateStep[] }>;

/** E04-REQ-22..24, 26: Save steps. */
export async function saveStepsAction(roleId: string, input: unknown): Promise<StepsSaveResult> {
  const who = await actor();
  const result = await guarded(() => saveSteps(who, roleId, input));
  if (!result.ok) return result;
  revalidatePath("/", "layout");
  // The steps as saved (trimmed, defaults filled), so the editor shows what is stored.
  const { definition } = result.data;
  return {
    ok: true,
    data: { version: result.data.version.version, changed: result.data.changed, formQuestions: formQuestionsOf(definition), candidateSteps: stepsOf(definition) },
  };
}

export type StepSendResult = ActionResult<null>;

/** E04-REQ-28, 32: Send (or Send again) and Ask again on the profile. */
export async function stepAction(kind: "send" | "ask_again", applicationId: string, stepId: string): Promise<StepSendResult> {
  const who = await actor();
  const result = await guarded(() => (kind === "send" ? sendStep(who, applicationId, stepId) : reopenStep(who, applicationId, stepId)));
  if (!result.ok) return result;
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

/**
 * "Add answers", "Add video" and "Correct" on the profile: staff record a step
 * for a candidate. Fields: `kind`, `corrects` (when correcting), then `q_<id>`,
 * `file` and `removeFile` for a questionnaire, `url` and `note` for a video.
 */
export async function recordStepAction(applicationId: string, stepId: string, formData: FormData): Promise<ActionResult<null>> {
  const who = await actor();
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const result = await guarded(async () => {
    let post: StaffStepPost;
    if (text("kind") === "intro_video") {
      post = { kind: "intro_video", url: text("url"), note: text("note") };
    } else {
      const chosen = formData.get("file");
      // An empty file input still arrives as a zero-byte file; the dialog refuses a chosen empty one.
      const file = chosen && typeof chosen !== "string" && chosen.size > 0 ? chosen : null;
      if (file && file.size > MAX_DOCUMENT_BYTES) return fail("file_refused", "Larger than the 25 MB limit.", { file: "Larger than the 25 MB limit." });
      post = {
        kind: "questionnaire",
        answers: Object.fromEntries([...formData.entries()].filter(([key]) => key.startsWith("q_"))),
        file: file ? { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } : null,
        removeFile: formData.get("removeFile") !== null,
      };
    }
    return recordStepForCandidate(who, applicationId, stepId, post, text("corrects") || null);
  });
  if (!result.ok) return result;
  const { documentId } = result.data;
  if (documentId) runAfterResponse(() => extractDocumentText(documentId));
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}
