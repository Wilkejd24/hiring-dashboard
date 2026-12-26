"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isLinkDead } from "@/data/access";
import { issueReviewDocumentLink } from "@/data/access/document-links";
import { nameViewer, reviewCredential } from "@/data/access/review";
import { errorFields } from "@/data/core/log";
import { pendingCookieName, reviewCookiePath, viewerCookie } from "@/data/core/review-session";
import { clientAddress } from "@/data/http/client-address";
import { secureFromHeaders } from "./session-cookie";

export type NameState = { message: string } | null;

/**
 * E03-REQ-26: the name step, the only thing a link holder can change. Needs
 * a valid pending or viewer cookie for this link. Sets the viewer cookie,
 * clears the pending one, and reloads the link's page.
 */
export async function nameAction(linkId: string, _previous: NameState, formData: FormData): Promise<NameState> {
  const store = await cookies();
  const requestHeaders = await headers();
  const credential = await reviewCredential(linkId, (n) => store.get(n)?.value);
  let viewerId: string;
  try {
    const result = await nameViewer(credential, formData.get("name"), clientAddress(requestHeaders));
    if (!result.ok) return { message: result.message };
    viewerId = result.viewerId;
  } catch (error) {
    if (isLinkDead(error)) redirect(`/review/${linkId}`);
    console.error("share_link.name_failed", errorFields(error));
    return { message: "Couldn't save your name. Check your connection and try again." };
  }
  const secure = secureFromHeaders(requestHeaders);
  const cookie = await viewerCookie(linkId, viewerId, new Date(), secure);
  store.set(cookie.name, cookie.value, { path: cookie.path, maxAge: cookie.maxAge, httpOnly: true, sameSite: "lax", secure });
  store.set(pendingCookieName(linkId), "", { path: reviewCookiePath(linkId), maxAge: 0, httpOnly: true, sameSite: "lax", secure });
  redirect(`/review/${linkId}`);
}

export type ReviewLinkResult = { ok: true; url: string } | { ok: false; dead?: true; message: string };

/** E03-REQ-29, 30: a 5-minute file link for one document shown on the link. */
export async function reviewDocumentLinkAction(linkId: string, documentId: string, disposition: "inline" | "attachment"): Promise<ReviewLinkResult> {
  const store = await cookies();
  const credential = await reviewCredential(linkId, (n) => store.get(n)?.value);
  if (credential.kind !== "viewer") return { ok: false, dead: true, message: "This link no longer works." };
  try {
    const result = await issueReviewDocumentLink(credential.actor, documentId, disposition);
    return result.ok ? { ok: true, url: result.data.url } : { ok: false, message: result.error.message };
  } catch (error) {
    if (isLinkDead(error)) return { ok: false, dead: true, message: "This link no longer works." };
    console.error("review.document_link_failed", errorFields(error));
    return { ok: false, message: "Couldn't open this document. Try again." };
  }
}
