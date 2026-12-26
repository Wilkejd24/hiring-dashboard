import { openDocumentLink } from "@/data/access/document-links";
import { contentDisposition } from "@/data/http/content-disposition";
import { errorFields } from "@/data/core/log";

export const dynamic = "force-dynamic";

/** An inline PDF: private and not sniffed, but no CSP sandbox (see GET). */
const PDF_PREVIEW_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

/** Every other response, refusals included. */
const PRIVATE_HEADERS = { ...PDF_PREVIEW_HEADERS, "Content-Security-Policy": "sandbox" };

/**
 * GET /files/<token> (AD-6, AD-16): streams one stored document for the
 * holder of a link the data access layer issued, for 5 minutes. The response
 * names no bucket or storage host. A tampered link is refused (403), an
 * expired one is gone (410), a removed document is not found (404).
 *
 * Every response carries `Content-Security-Policy: sandbox` except an inline
 * PDF (BMad HQ design choice 2, applied 2026-12-14 after the preview check
 * failed): a PDF viewer inside a sandboxed document does not render in every
 * browser (Safari's PDFKit is a plugin; Firefox's pdf.js needs scripts). An
 * inline PDF keeps the checked `application/pdf` type, `nosniff`,
 * `private, no-store` and the 5-minute signed link. Images, attachments and
 * error answers keep the sandbox.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await params;
  let opened: Awaited<ReturnType<typeof openDocumentLink>>;
  try {
    opened = await openDocumentLink(token, new Date());
  } catch (error) {
    // Fails closed (for example, FILE_LINK_SECRET missing): no file, private headers still set.
    console.error("file link failed", errorFields(error));
    return new Response("This document can't be opened right now.", {
      status: 500,
      headers: { ...PRIVATE_HEADERS, "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  if (!opened.ok) {
    return new Response(opened.message, {
      status: opened.status,
      headers: { ...PRIVATE_HEADERS, "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return new Response(opened.body, {
    status: 200,
    headers: {
      ...(opened.disposition === "inline" && opened.mediaType === "application/pdf" ? PDF_PREVIEW_HEADERS : PRIVATE_HEADERS),
      "Content-Type": opened.contentType,
      "Content-Length": String(opened.size),
      "Content-Disposition": contentDisposition(opened.disposition, opened.fileName),
    },
  });
}
