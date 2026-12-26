"use server";

import { actorFromSession } from "@/data/access";
import { openRowDialog, type RowDialog, type RowDialogData } from "@/data/access/row-actions";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

export async function openRowDialogAction(roleId: string, applicationId: string, dialog: RowDialog): Promise<ActionResult<RowDialogData>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    return await openRowDialog(actor, roleId, applicationId, dialog);
  } catch (error) {
    console.error("row_dialog.open_failed", errorFields(error));
    return fail("save_failed", "Couldn't open that. Try again.");
  }
}
