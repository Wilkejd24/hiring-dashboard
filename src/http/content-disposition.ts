/**
 * A `Content-Disposition` header value with the file name in both forms:
 * an ASCII fallback (`filename="…"`) and the exact UTF-8 name as RFC 5987
 * `filename*`. Quotes, backslashes and control characters never reach the header.
 */
export function contentDisposition(disposition: "inline" | "attachment", fileName: string): string {
  const fallback =
    fileName
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\x20-\x7e]/g, "_")
      .replace(/["\\]/g, "_")
      .trim() || "document";
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${disposition}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
