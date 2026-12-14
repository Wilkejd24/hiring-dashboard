import { openDocumentLink } from "@/src/access/documents";
import { contentDisposition } from "@/src/http/content-disposition";

export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "sandbox",
};

/**
 * GET /files/<token> (AD-6, AD-16): streams one stored document for the
 * holder of a link the data access layer issued, for 5 minutes. The response
 * names no bucket or storage host. A tampered link is refused (403), an
 * expired one is gone (410), a removed document is not found (404).
 *
 * Every response carries `Content-Security-Policy: sandbox`, inline PDFs
 * included: Chrome's PDF viewer renders under it (checked 2026-12-14 with
 * Chrome for Testing 158 in an iframe, so the plan's allowance to drop it was not used).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await params;
  let opened: Awaited<ReturnType<typeof openDocumentLink>>;
  try {
    opened = await openDocumentLink(token, new Date());
  } catch (error) {
    // Fails closed (for example, FILE_LINK_SECRET missing): no file, private headers still set.
    console.error("file link failed", error instanceof Error ? error.message : String(error));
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
      ...PRIVATE_HEADERS,
      "Content-Type": opened.contentType,
      "Content-Length": String(opened.size),
      "Content-Disposition": contentDisposition(opened.disposition, opened.fileName),
    },
  });
}
