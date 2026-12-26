"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { eraseDocument, removeDocument } from "@/data/access/documents";
import { issueDocumentLink } from "@/data/access/document-links";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { errorFields } from "@/data/core/log";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/**
 * E02-UX-44, 47: asks for a 5-minute link to preview (inline) or download
 * (attachment) one document. The page uses the link at once and never shows it.
 */
export async function documentLinkAction(documentId: string, disposition: "inline" | "attachment"): Promise<ActionResult<{ url: string }>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await issueDocumentLink(actor, documentId, disposition);
    return result.ok ? ok({ url: result.data.url }) : result;
  } catch (error) {
    console.error("document link failed", errorFields(error));
    return fail("link_failed", "Couldn't open this document. Try again.");
  }
}

/** E02-REQ-53, E02-UX-49: hides a document from the profile and the count. */
export async function removeDocumentAction(documentId: string): Promise<ActionResult<null>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await removeDocument(actor, documentId);
    if (!result.ok) return result;
    revalidatePath("/", "layout");
    return ok(null);
  } catch (error) {
    console.error("document remove failed", errorFields(error));
    return fail("save_failed", COULD_NOT_SAVE);
  }
}

/** "Erase for good" (admins): the file, its text and its name. Can't be undone. */
export async function eraseDocumentAction(documentId: string): Promise<ActionResult<null>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await eraseDocument(actor, documentId);
    if (!result.ok) return result;
    revalidatePath("/", "layout");
    return ok(null);
  } catch (error) {
    console.error("document erase failed", errorFields(error));
    return fail("save_failed", COULD_NOT_SAVE);
  }
}
