import { actorFromSession, isAccessRefused } from "@/data/access";
import { openAttachment } from "@/data/access/communications-attachments";
import { attachmentNotFound, attachmentResponse } from "@/data/http/attachment-response";
import { staffSessionFrom } from "@/data/identity/session";

/** Story 22.13: one attachment, or with `?v=small` its small picture, for whoever may see it. Checked on every request. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await staffSessionFrom(request.headers);
  if (!session) return attachmentNotFound();
  const { id } = await params;
  try {
    const found = await openAttachment(actorFromSession(session), id, new URL(request.url).searchParams.get("v") === "small");
    return found ? attachmentResponse(found) : attachmentNotFound();
  } catch (error) {
    if (isAccessRefused(error)) return attachmentNotFound();
    throw error;
  }
}
