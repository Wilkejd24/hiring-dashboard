"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actorFromSession } from "@/src/access";
import { addCandidate, updateApplicant } from "@/src/access/candidates";
import {
  changeRoleStatus,
  createRole,
  saveStages,
  updateRole,
} from "@/src/access/roles";
import { fail, type ActionResult } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";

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

const SAVE_FAILED_MESSAGE =
  "Couldn't save. Check your connection and try again.";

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
    console.error("hiring action failed", error);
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
      ministerial: checked(formData, "ministerial"),
      worksWithMinors: checked(formData, "worksWithMinors"),
    }),
  );
  if (!result.ok) return result;
  revalidateHiring();
  redirect(`/roles/${result.data.id}/setup`);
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
      ministerial: checked(formData, "ministerial"),
      worksWithMinors: checked(formData, "worksWithMinors"),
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
    }),
  );
  if (result.ok) revalidateHiring();
  return bare(result);
}

export type StagesResult = ActionResult<{ version: number; changed: boolean }>;

/** E02-REQ-05, 08, 09: saves the whole stage list. */
export async function saveStagesAction(
  roleId: string,
  definition: unknown,
): Promise<StagesResult> {
  const who = await actor();
  const result = await guarded(() => saveStages(who, roleId, definition));
  if (!result.ok) return result;
  revalidateHiring();
  return {
    ok: true,
    data: {
      version: result.data.version.version,
      changed: result.data.changed,
    },
  };
}

export type AddCandidateState = ActionResult<{
  samePerson: { name: string; otherRoles: string[] } | null;
}> | null;

/**
 * E02-REQ-10..13, 40: + Add candidate. A matching email first returns the
 * Same person notice; a created or duplicate application opens its profile.
 */
export async function addCandidateAction(
  _previous: AddCandidateState,
  formData: FormData,
): Promise<AddCandidateState> {
  const roleId = text(formData, "roleId") ?? "";
  const who = await actor();
  const result = await guarded(() =>
    addCandidate(who, roleId, {
      name: text(formData, "name") ?? "",
      email: text(formData, "email"),
      phone: text(formData, "phone"),
      source: text(formData, "source"),
      confirmSamePerson: text(formData, "confirmSamePerson") === "true",
    }),
  );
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
      `/roles/${outcome.roleId}/applications/${outcome.applicationId}?notice=duplicate`,
    );
  redirect(`/roles/${outcome.roleId}/applications/${outcome.applicationId}`);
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
