import { actorFromSession, isAccessRefused } from "@/src/access";
import { listRequestFiles } from "@/src/access/communication-attachments";
import { attachmentEntries } from "@/src/communications/attachment-zip";
import { safeZipName, zipStream } from "@/src/core/zip-stream";
import { attachmentNotFound, attachmentResponse } from "@/src/http/attachment-response";
import { contentDisposition } from "@/src/http/content-disposition";
import { exportZip } from "@/src/http/export-response";
import { staffSessionFrom } from "@/src/identity/session";
import { getFileStore } from "@/src/platform/files";

/** Story 22.13: "Download all": the files of both spots in one ZIP, or the one file there is. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await staffSessionFrom(request.headers);
  if (!session) return attachmentNotFound();
  const { id } = await params;
  try {
    const found = await listRequestFiles(actorFromSession(session), id);
    if (!found) return attachmentNotFound();
    const [first] = found.files;
    if (found.files.length === 1 && first) {
      const stored = await getFileStore().get(first.storageKey);
      return stored ? attachmentResponse({ ...stored, mediaType: first.mediaType, name: first.name, inPlace: false }) : attachmentNotFound();
    }
    return exportZip(zipStream(attachmentEntries(found.files)), contentDisposition("attachment", `${safeZipName(found.what)} files.zip`));
  } catch (error) {
    if (isAccessRefused(error)) return attachmentNotFound();
    throw error;
  }
}
