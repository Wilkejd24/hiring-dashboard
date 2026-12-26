import { actorFromSession, isAccessRefused } from "@/data/access";
import { findLeftFile } from "@/data/access/leaving";
import { findHandedInFile } from "@/data/access/receipts-hand-in";
import { filePolicy, FRAMING } from "@/data/http/file-policy";
import { staffSessionFrom } from "@/data/identity/session";
import { getFileStore } from "@/data/platform/files";
import { notFound as missing, PRIVATE } from "../../../export-response";

/**
 * A receipt's file, for finance only: while a hand-in holds it (story 21.4), or while it is not handed in and its owner
 * is deactivated (story 19.9).
 */

const EXTENSION: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic", "application/pdf": "pdf" };

const notFound = () => {
  const response = missing();
  for (const [name, value] of Object.entries(FRAMING)) response.headers.set(name, value);
  return response;
};

export async function GET(request: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const session = await staffSessionFrom(request.headers);
  if (!session) return notFound();
  const { fileId } = await params;
  const asked = new URL(request.url).searchParams.get("v");
  try {
    const actor = actorFromSession(session);
    const file = (await findHandedInFile(actor, fileId)) ?? (await findLeftFile(actor, fileId));
    if (!file) return notFound();
    const key = asked === "readable" ? file.readableKey : asked === "thumbnail" ? file.thumbnailKey : file.originalKey;
    const stored = key ? await getFileStore().get(key) : null;
    if (!stored) return notFound();
    const mediaType = key === file.originalKey ? file.mediaType : "image/jpeg";
    return new Response(stored.body, {
      headers: {
        ...PRIVATE,
        "Content-Type": mediaType,
        "Content-Length": String(stored.size),
        "Content-Disposition": `${mediaType === "image/heic" ? "attachment" : "inline"}; filename="receipt.${EXTENSION[mediaType] ?? "bin"}"`,
        ...filePolicy(mediaType),
      },
    });
  } catch (error) {
    if (isAccessRefused(error)) return notFound();
    throw error;
  }
}
