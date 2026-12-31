"use server";

// Server actions that create, delete and change a role: its details, online applications and status.

import { redirect } from "next/navigation";
import { changeRoleStatus, createRole, deleteDraftRole, updateRole, updateRolePublic } from "@/data/access/roles";
import type { ActionResult } from "@/data/core/result";
import { checked, text } from "./form-values";
import { bare, guarded, revalidateHiring, type FormState } from "../../../data/access/hiring-action-guard";
import { actor } from "@/data/access/staff-actor";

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
      profileFile: text(formData, "profileFile") ?? "",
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
