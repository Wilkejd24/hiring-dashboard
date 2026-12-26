import { contentDisposition } from "./content-disposition";
import { filePolicy, FRAMING } from "./file-policy";

/**
 * Story 22.13: a stored attachment on the wire. Only pictures a browser can draw and PDFs may show in place; everything
 * else, SVG and HEIC above all, is a download of unnamed bytes. Never kept by a shared cache.
 */

const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", ...FRAMING };

export const attachmentNotFound = () => new Response("Not found", { status: 404, headers: PRIVATE });

export function attachmentResponse(file: { body: ReadableStream<Uint8Array>; size: number; mediaType: string; name: string; inPlace: boolean }) {
  return new Response(file.body, {
    headers: {
      ...PRIVATE,
      "Content-Type": file.inPlace ? file.mediaType : "application/octet-stream",
      "Content-Length": String(file.size),
      "Content-Disposition": contentDisposition(file.inPlace ? "inline" : "attachment", file.name),
      // A download is never shown, so it is sandboxed whatever it is.
      ...filePolicy(file.inPlace ? file.mediaType : "application/octet-stream"),
    },
  });
}
