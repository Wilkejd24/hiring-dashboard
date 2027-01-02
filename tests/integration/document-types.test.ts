import { describe, expect, it } from "vitest";
import {
  acceptsByName,
  checkDocumentFile,
  cleanFileName,
  DOCUMENT_ACCEPT,
  DOCUMENT_HINT,
  formatFileSize,
  isPreviewable,
  isSearchableType,
  MAX_DOCUMENT_BYTES,
} from "@/data/core/document-types";
import { FILE_LINK_SECONDS, signFileLink, verifyFileLink } from "@/data/core/file-link";
import { contentDisposition } from "@/data/http/content-disposition";
import { isSameOrigin } from "@/data/http/same-origin";

const bytes = (...values: (number | string)[]) =>
  new Uint8Array(values.flatMap((v) => (typeof v === "string" ? [...new TextEncoder().encode(v)] : [v])));

const PDF = bytes("%PDF-1.4\n%test\n");
const DOCX = bytes(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00);
const DOC = bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
const ODT = bytes(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, "mimetypeapplication/vnd.oasis.opendocument.text");
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const EXE = bytes("MZ", 0x90, 0x00, 0x03);

const check = (name: string, content: Uint8Array, size = content.byteLength) => checkDocumentFile(name, size, content);

describe("document types (E02-REQ-20, AD-16)", () => {
  it("accepts each allowed type by extension and first bytes", () => {
    expect(check("Resume.pdf", PDF)).toMatchObject({ ok: true, mediaType: "application/pdf", fileName: "Resume.pdf" });
    expect(check("Cover letter.docx", DOCX)).toMatchObject({
      ok: true,
      mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    expect(check("Old letter.DOC", DOC)).toMatchObject({ ok: true, mediaType: "application/msword" });
    expect(check("Notes.txt", bytes("Fluent in Spanish — très bien\n"))).toMatchObject({ ok: true, mediaType: "text/plain" });
    expect(check("Photo.jpg", JPEG)).toMatchObject({ ok: true, mediaType: "image/jpeg" });
    expect(check("Photo.jpeg", JPEG)).toMatchObject({ ok: true, mediaType: "image/jpeg" });
    expect(check("Certificate.png", PNG)).toMatchObject({ ok: true, mediaType: "image/png" });
  });

  it("refuses other extensions, a renamed file, oversize and empty files with a cause", () => {
    expect(check("setup.exe", EXE)).toMatchObject({ ok: false, reason: "type", message: "Not a PDF, Word, OpenDocument, text, JPEG or PNG file." });
    expect(check("Video.mp4", PDF)).toMatchObject({ ok: false, reason: "type" });
    expect(check("Resume", PDF)).toMatchObject({ ok: false, reason: "type" });
    expect(check("setup.pdf", EXE)).toMatchObject({ ok: false, reason: "content", message: "The file isn't really a PDF." });
    expect(check("photo.png", JPEG)).toMatchObject({ ok: false, reason: "content" });
    expect(check("Resume.pdf", PDF, MAX_DOCUMENT_BYTES + 1)).toMatchObject({ ok: false, reason: "too_large", message: "Larger than the 25 MB limit." });
    expect(check("Resume.pdf", PDF, MAX_DOCUMENT_BYTES)).toMatchObject({ ok: true });
    // A 60 MB video is refused with the limit named, before its type.
    expect(check("Interview.mov", new Uint8Array(4), 60 * 1024 * 1024)).toMatchObject({ ok: false, reason: "too_large" });
    expect(check("Empty.pdf", new Uint8Array(0))).toMatchObject({ ok: false, reason: "empty" });
  });

  it("E02-REQ-20, 68: .odt is an OpenDocument text file (PK zip), stored for download only, not searchable", () => {
    expect(check("References.odt", ODT)).toMatchObject({ ok: true, mediaType: "application/vnd.oasis.opendocument.text" });
    expect(check("References.ODT", ODT)).toMatchObject({ ok: true });
    expect(check("References.odt", PDF)).toMatchObject({ ok: false, reason: "content", message: "The file isn't really an OpenDocument text file." });
    expect(isPreviewable("application/vnd.oasis.opendocument.text")).toBe(false);
    expect(isPreviewable("application/msword")).toBe(false);
    expect(isPreviewable("text/plain")).toBe(false);
    expect(isPreviewable("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(true);
    expect(isSearchableType("application/vnd.oasis.opendocument.text")).toBe(false);
    expect(isSearchableType("application/msword")).toBe(false);
    expect(isSearchableType("application/pdf")).toBe(true);
    expect(DOCUMENT_ACCEPT.split(",")).toContain(".odt");
    expect(DOCUMENT_HINT).toBe("PDF, Word, OpenDocument, text, JPEG or PNG · up to 25 MB each");
  });

  it("AD-23: .html and .htm are not upload types (only inside the import ZIP)", () => {
    expect(check("application.html", bytes("<html><body>Hi</body></html>"))).toMatchObject({ ok: false, reason: "type" });
    expect(acceptsByName("application.HTM", 100)).toMatchObject({ ok: false, reason: "type" });
    expect(DOCUMENT_ACCEPT).not.toMatch(/htm/);
  });

  it(".txt must be UTF-8 with no NUL byte", () => {
    expect(check("a.txt", bytes("abc", 0x00, "def"))).toMatchObject({ ok: false, reason: "content" });
    expect(check("a.txt", bytes("abc", 0xc3, 0x28))).toMatchObject({ ok: false, reason: "content" });
    expect(check("a.txt", bytes(0xef, 0xbb, 0xbf, "with BOM"))).toMatchObject({ ok: true });
  });

  it("the browser pre-check uses the same name and size rules", () => {
    expect(acceptsByName("Resume.pdf", 1000)).toMatchObject({ ok: true });
    expect(acceptsByName("Video.mp4", 60 * 1024 * 1024)).toMatchObject({ ok: false, reason: "too_large" });
    expect(acceptsByName("setup.exe", 1000)).toMatchObject({ ok: false, reason: "type" });
    expect(acceptsByName(`${"a".repeat(260)}.pdf`, 1000)).toMatchObject({ ok: false, reason: "name" });
  });

  it("keeps only the base name, without control characters", () => {
    expect(cleanFileName("C:\\Users\\sam\\Resume.pdf")).toBe("Resume.pdf");
    expect(cleanFileName("../../etc/Resume\u0000.pdf")).toBe("Resume.pdf");
  });

  it("formats sizes for the document row", () => {
    expect(formatFileSize(500)).toBe("500 B");
    expect(formatFileSize(210 * 1024)).toBe("210 KB");
    expect(formatFileSize(1.4 * 1024 * 1024)).toBe("1.4 MB");
  });
});

describe("file links (AD-16)", () => {
  const SECRET = "a-test-secret-for-file-links-0123456789";
  const t0 = new Date("2026-12-14T15:00:00Z");
  const claims = { d: "0193b0a4-7c1e-7000-8000-000000000001", disp: "attachment" as const, u: "user-1" };

  it("a link verifies until 300 seconds have passed", async () => {
    const { token, expiresAt } = await signFileLink(claims, t0, SECRET);
    expect(expiresAt.getTime() - t0.getTime()).toBe(FILE_LINK_SECONDS * 1000);
    expect(await verifyFileLink(token, t0, SECRET)).toMatchObject({ ok: true, claims: { ...claims, exp: t0.getTime() / 1000 + 300 } });
    expect(await verifyFileLink(token, new Date(t0.getTime() + 299_000), SECRET)).toMatchObject({ ok: true });
    expect(await verifyFileLink(token, new Date(t0.getTime() + 301_000), SECRET)).toEqual({ ok: false, reason: "expired" });
  });

  it("an altered token, another secret or garbage is invalid", async () => {
    const { token } = await signFileLink(claims, t0, SECRET);
    const [payload, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...claims, d: "0193b0a4-7c1e-7000-8000-000000000002", exp: 9_999_999_999 })).toString("base64url");
    expect(await verifyFileLink(`${forged}.${sig}`, t0, SECRET)).toEqual({ ok: false, reason: "invalid" });
    const flipped = sig.slice(0, -2) + (sig.at(-2) === "A" ? "B" : "A") + sig.at(-1);
    expect(await verifyFileLink(`${payload}.${flipped}`, t0, SECRET)).toEqual({ ok: false, reason: "invalid" });
    expect(await verifyFileLink(token, t0, `${SECRET}x`)).toEqual({ ok: false, reason: "invalid" });
    expect(await verifyFileLink("garbage", t0, SECRET)).toEqual({ ok: false, reason: "invalid" });
    expect(await verifyFileLink("a.b.c", t0, SECRET)).toEqual({ ok: false, reason: "invalid" });
  });

  it("a missing or short secret fails closed", async () => {
    const saved = process.env.FILE_LINK_SECRET;
    delete process.env.FILE_LINK_SECRET;
    try {
      await expect(signFileLink(claims, t0)).rejects.toThrow("FILE_LINK_SECRET");
    } finally {
      process.env.FILE_LINK_SECRET = saved;
    }
    await expect(signFileLink(claims, t0, "short")).rejects.toThrow("FILE_LINK_SECRET");
    const { token } = await signFileLink(claims, t0, SECRET);
    await expect(verifyFileLink(token, t0, "")).rejects.toThrow("FILE_LINK_SECRET");
  });
});

describe("HTTP helpers", () => {
  it("Content-Disposition carries an ASCII fallback and the RFC 5987 name", () => {
    expect(contentDisposition("attachment", "Resume.pdf")).toBe(`attachment; filename="Resume.pdf"; filename*=UTF-8''Resume.pdf`);
    expect(contentDisposition("inline", 'Lettre "José" (1).pdf')).toBe(
      `inline; filename="Lettre _Jose_ (1).pdf"; filename*=UTF-8''Lettre%20%22Jos%C3%A9%22%20%281%29.pdf`,
    );
    expect(contentDisposition("attachment", "履歴書.pdf")).toBe(`attachment; filename="___.pdf"; filename*=UTF-8''%E5%B1%A5%E6%AD%B4%E6%9B%B8.pdf`);
  });

  it("same-origin: the Origin must match the host or the app URL; cross-site fetches are refused", () => {
    const req = (headers: Record<string, string>) => new Request("http://localhost:3000/applications/x/documents", { method: "POST", headers });
    expect(isSameOrigin(req({ origin: "http://localhost:3000", host: "localhost:3000" }), undefined)).toBe(true);
    expect(isSameOrigin(req({ origin: "https://app.example.org", host: "internal:8080" }), "https://app.example.org")).toBe(true);
    expect(isSameOrigin(req({ host: "localhost:3000" }), undefined)).toBe(false);
    expect(isSameOrigin(req({ origin: "https://evil.example", host: "localhost:3000" }), "http://localhost:3000")).toBe(false);
    expect(isSameOrigin(req({ origin: "http://localhost:3000", host: "localhost:3000", "sec-fetch-site": "cross-site" }), undefined)).toBe(false);
    expect(isSameOrigin(req({ origin: "null", host: "localhost:3000" }), undefined)).toBe(false);
  });
});
