import { actorFromSession, isAccessRefused } from "@/data/access";
import { listRequestFiles } from "@/data/access/communications-attachments";
import { attachmentEntries } from "@/data/communications/attachment-zip";
import { safeZipName, zipStream } from "@/data/core/zip-stream";
import { attachmentNotFound, attachmentResponse } from "@/data/http/attachment-response";
import { contentDisposition } from "@/data/http/content-disposition";
import { exportZip } from "@/data/http/export-response";
import { staffSessionFrom } from "@/data/identity/session";
import { getFileStore } from "@/data/platform/files";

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
