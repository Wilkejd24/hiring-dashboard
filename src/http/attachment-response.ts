import { contentDisposition } from "./content-disposition";

/**
 * Story 22.13: a stored attachment on the wire. Only pictures a browser can draw and PDFs may show in place; everything
 * else, SVG and HEIC above all, is a download of unnamed bytes. Never kept by a shared cache.
 */

// The framing rules are here because next.config.ts leaves this path out of the app-wide ones.
const FRAMES = "frame-ancestors 'self'";
const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN", "Content-Security-Policy": FRAMES };

export const attachmentNotFound = () => new Response("Not found", { status: 404, headers: PRIVATE });

export function attachmentResponse(file: { body: ReadableStream<Uint8Array>; size: number; mediaType: string; name: string; inPlace: boolean }) {
  return new Response(file.body, {
    headers: {
      ...PRIVATE,
      "Content-Type": file.inPlace ? file.mediaType : "application/octet-stream",
      "Content-Length": String(file.size),
      "Content-Disposition": contentDisposition(file.inPlace ? "inline" : "attachment", file.name),
      // Nothing in a file may run. A browser's own PDF viewer does not work under a sandbox.
      ...(file.inPlace && file.mediaType === "application/pdf" ? {} : { "Content-Security-Policy": `sandbox; default-src 'none'; ${FRAMES}` }),
    },
  });
}
