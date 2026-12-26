"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { actorFromSession } from "@/data/access";
import { createShareLink, revokeShareLink, setShareLinkCandidates, shareAddress } from "@/data/access/share-links";
import { errorFields } from "@/data/core/log";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

const FAILED = "Couldn't save. Check your connection and try again.";

async function actor() {
  return actorFromSession(await requireStaffSession());
}

/** The app's address: the configured URL, else this request's host. */
async function appOrigin(): Promise<string> {
  const configured = process.env.BETTER_AUTH_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through
    }
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (/^localhost(:\d+)?$/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

/** E03-REQ-15, 16: creates the link and returns its address, shown once. */
export async function createShareLinkAction(roleId: string, input: { label: string; applicationIds: string[] }): Promise<ActionResult<{ address: string }>> {
  const a = await actor();
  try {
    const result = await createShareLink(a, roleId, input);
    if (!result.ok) return result;
    revalidatePath("/", "layout");
    return ok({ address: shareAddress(await appOrigin(), result.data.token) });
  } catch (error) {
    console.error("share_link.create_failed", errorFields(error));
    return fail("save_failed", FAILED);
  }
}

/** E03-REQ-18: adds and removes picks. */
export async function setShareLinkCandidatesAction(linkId: string, input: { add: string[]; remove: string[] }): Promise<ActionResult<null>> {
  const a = await actor();
  try {
    const result = await setShareLinkCandidates(a, linkId, input);
    if (!result.ok) return result;
    revalidatePath("/", "layout");
    return ok(null);
  } catch (error) {
    console.error("share_link.candidates_failed", errorFields(error));
    return fail("save_failed", FAILED);
  }
}

/** E03-REQ-21: revokes the link at once. */
export async function revokeShareLinkAction(linkId: string): Promise<ActionResult<null>> {
  const a = await actor();
  try {
    const result = await revokeShareLink(a, linkId);
    if (!result.ok) return result;
    revalidatePath("/", "layout");
    return ok(null);
  } catch (error) {
    console.error("share_link.revoke_failed", errorFields(error));
    return fail("save_failed", FAILED);
  }
}
