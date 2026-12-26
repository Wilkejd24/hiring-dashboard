import { actorFromSession, isAccessRefused } from "@/data/access";
import { getReceiptFile, type FileVariant } from "@/data/access/receipts-add";
import { filePolicy, FRAMING } from "@/data/http/file-policy";
import { staffSessionFrom } from "@/data/identity/session";

/**
 * A receipt's file, for its owner only (story 21.2). Checked on every request; never kept by a shared cache; the
 * name sent is made up here, never the one the file came with.
 */

const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", ...FRAMING };
const EXTENSION: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic", "application/pdf": "pdf" };

const notFound = () => new Response("Not found", { status: 404, headers: PRIVATE });

export async function GET(request: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const session = await staffSessionFrom(request.headers);
  if (!session) return notFound();
  const { fileId } = await params;
  const asked = new URL(request.url).searchParams.get("v");
  const variant: FileVariant = asked === "readable" || asked === "thumbnail" ? asked : "original";
  try {
    const found = await getReceiptFile(actorFromSession(session), fileId, variant);
    if (!found) return notFound();
    const { stored, mediaType } = found;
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
