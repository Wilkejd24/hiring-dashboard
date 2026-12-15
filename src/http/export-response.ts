/**
 * Answers of the export routes (stories 6.8, 6.9): never cached, never
 * indexed, never sniffed. A ZIP is an attachment; anything else is a short
 * plain-text page.
 */
export const EXPORT_HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" };

export function exportText(status: number, message: string): Response {
  return new Response(message, { status, headers: { ...EXPORT_HEADERS, "Content-Type": "text/plain; charset=utf-8" } });
}

export function exportZip(body: ReadableStream<Uint8Array>, contentDispositionValue: string): Response {
  return new Response(body, { status: 200, headers: { ...EXPORT_HEADERS, "Content-Type": "application/zip", "Content-Disposition": contentDispositionValue } });
}
