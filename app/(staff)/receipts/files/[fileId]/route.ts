import { actorFromSession, isAccessRefused } from "@/src/access";
import { getReceiptFile, type FileVariant } from "@/src/access/receipts-add";
import { staffSessionFrom } from "@/src/identity/session";

/**
 * A receipt's file, for its owner only (story 21.2). Checked on every request; never kept by a shared cache; the
 * name sent is made up here, never the one the file came with.
 */

const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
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
    const isPdf = mediaType === "application/pdf";
    return new Response(stored.body, {
      headers: {
        ...PRIVATE,
        "Content-Type": mediaType,
        "Content-Length": String(stored.size),
        "Content-Disposition": `${mediaType === "image/heic" ? "attachment" : "inline"}; filename="receipt.${EXTENSION[mediaType] ?? "bin"}"`,
        // Nothing in a file may run. A browser's own PDF viewer does not work under a sandbox.
        ...(isPdf ? {} : { "Content-Security-Policy": "sandbox; default-src 'none'" }),
      },
    });
  } catch (error) {
    if (isAccessRefused(error)) return notFound();
    throw error;
  }
}
