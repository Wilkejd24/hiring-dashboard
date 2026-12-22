"use server";

import { actorFromSession } from "@/src/access";
import { openRowDialog, type RowDialog, type RowDialogData } from "@/src/access/row-actions";
import { errorFields } from "@/src/core/log";
import { fail, type ActionResult } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";

export async function openRowDialogAction(roleId: string, applicationId: string, dialog: RowDialog): Promise<ActionResult<RowDialogData>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    return await openRowDialog(actor, roleId, applicationId, dialog);
  } catch (error) {
    console.error("row_dialog.open_failed", errorFields(error));
    return fail("save_failed", "Couldn't open that. Try again.");
  }
}
