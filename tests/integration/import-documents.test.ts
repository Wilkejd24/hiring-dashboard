// Files attached by an import, and the ones left out.

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { uploadDocument, listDocuments } from "@/data/access/documents";
import { previewImport } from "@/data/access/import";
import { MAX_DOCUMENT_BYTES } from "@/data/core/document-types";
import { MAX_ZIP_BYTES } from "@/data/core/import-zip-rules";
import { document, person } from "@/data/core/schema";
import { application } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { setFileStoreForTests, type FileStore } from "@/data/platform/files";
import { addCandidateOk, auditEvents } from "./helpers";
import { indeedPage, secondDriveZip, zipOf } from "../fixtures/drive-folder";
import { PDF, ZIPPED, enc, csvOf, entriesOf, previewOk, confirm, confirmOk, setup, apps, docs, store, suiteHooks } from "./import-setup";

/**
 * F-R1 fault injection: HTML-to-text throws for a page holding `htmlThrowsOn`,
 * and the route's `confirmImport` throws when `confirmThrows` is set. Both
 * pass through to the real code otherwise.
 */
const faults = vi.hoisted(() => ({ htmlThrowsOn: null as string | null, confirmThrows: false }));

vi.mock("@/data/core/html-text", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/data/core/html-text")>();
  return {
    ...actual,
    htmlToText: (html: string | Uint8Array) => {
      const textOf = typeof html === "string" ? html : new TextDecoder().decode(html);
      if (faults.htmlThrowsOn && textOf.includes(faults.htmlThrowsOn)) throw new RangeError("test failure in the HTML step");
      return actual.htmlToText(html);
    },
  };
});

vi.mock("@/data/access/import-confirm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/data/access/import-confirm")>();
  return {
    ...actual,
    confirmImport: async (...args: Parameters<typeof actual.confirmImport>) => {
      if (faults.confirmThrows) throw new Error("test failure after the save");
      return actual.confirmImport(...args);
    },
  };
});

describe("import (story 2.4)", () => {
  suiteHooks({ faults });

  it("E02-REQ-63, 64, 67: either-order files attach; the Marina page is assigned by hand and stored as its visible text", async () => {
    const { hm, role } = await setup();
    const zip = zipOf([
      { path: "Applications/Sam Rivera resume.pdf", bytes: PDF("Sam") },
      { path: "Applications/sam_rivera-cover.docx", bytes: ZIPPED("Sam") },
      { path: "Applications/Solis-Hartwell, Marina - Resume.pdf", bytes: PDF("Marina") },
      { path: "Applications/marina-hartwell-original-application.HTML", bytes: indeedPage("Marina Hartwell") },
    ]);
    const csv = csvOf("Sam Rivera,,,,,,,", "Marina Solis-Hartwell,,,,,,,");
    const preview = await previewOk(hm, role.id, csv, {}, zip);
    expect(preview.files.matched.map((f) => [f.name, f.rowIndex])).toEqual([
      ["Sam Rivera resume.pdf", 0],
      ["sam_rivera-cover.docx", 0],
      ["Solis-Hartwell, Marina - Resume.pdf", 1],
    ]);
    expect(preview.files.unmatched).toEqual([{ name: "marina-hartwell-original-application.HTML", path: "Applications/marina-hartwell-original-application.HTML", size: expect.any(Number), rowIndexes: [] }]);

    const done = await confirmOk(hm, role.id, csv, {}, zip, { "marina-hartwell-original-application.HTML": 1 });
    expect(done.files).toEqual({ attached: 4, skipped: [], leftOut: 0 });
    const rows = await getDb().select({ id: application.id, name: person.name }).from(application).innerJoin(person, eq(person.id, application.personId));
    const idOf = (name: string) => rows.find((r) => r.name === name)!.id;
    expect((await listDocuments(hm, idOf("Sam Rivera"))).map((d) => d.fileName)).toEqual(["Sam Rivera resume.pdf", "sam_rivera-cover.docx"]);
    const marina = await listDocuments(hm, idOf("Marina Solis-Hartwell"));
    expect(marina.map((d) => [d.fileName, d.mediaType])).toEqual([
      ["Solis-Hartwell, Marina - Resume.pdf", "application/pdf"],
      ["marina-hartwell-original-application (Indeed application).txt", "text/plain"],
    ]);
    const [page] = await getDb().select().from(document).where(eq(document.fileName, "marina-hartwell-original-application (Indeed application).txt"));
    const stored = await store.get(page.storageKey);
    const text = await new Response(stored!.body).text();
    expect(text).toBe("Marina Hartwell\n\nApplied for Worship Director & Music\n\nLed worship for 6 years\nFluent in Spanish\n");
    expect(text).not.toMatch(/<|script|dataLayer/);
  });

  it("hand assignment: the server refuses a non-unmatched file or a row this import doesn't create, writing nothing", async () => {
    const { hm, role } = await setup();
    await addCandidateOk(hm, role.id, { name: "Tom Reyes", email: "tom@example.org" });
    const zip = zipOf([
      { path: "Applications/Sam Rivera resume.pdf", bytes: PDF("Sam") },
      { path: "Applications/Profile.pdf", bytes: PDF("someone") },
    ]);
    const csv = csvOf("Sam Rivera,,,,,,,", "Tom Reyes,tom@example.org,,,,,,");
    const before = (await apps()).length;
    const attempts: Record<string, number>[] = [{ "Sam Rivera resume.pdf": 0 }, { "Profile.pdf": 1 }, { "Profile.pdf": 7 }, { "Nope.pdf": 0 }];
    for (const assignments of attempts) {
      expect(await confirm(hm, role.id, csv, {}, zip, assignments)).toMatchObject({ ok: false, error: { code: "invalid_assignment" } });
    }
    expect(await confirm(hm, role.id, csv, {}, null, { "Profile.pdf": 0 })).toMatchObject({ ok: false, error: { code: "invalid_assignment" } });
    expect(await apps()).toHaveLength(before);
    expect(await docs()).toHaveLength(0);
    expect((await auditEvents()).filter((e) => e.action === "candidate.imported")).toHaveLength(0);
  });

  it("E02-REQ-69: a file matching two candidates and one matching none are listed; both left out, nothing stored", async () => {
    const { hm, role } = await setup();
    const zip = zipOf([
      { path: "Applications/Ana Cruz Diaz - Resume.pdf", bytes: PDF("Ana") },
      { path: "Applications/Sam Riverado.pdf", bytes: PDF("Sam") },
    ]);
    const csv = csvOf("Ana Cruz,,,,,,,", "Ana Cruz Diaz,,,,,,,", "Sam Rivera,,,,,,,");
    const preview = await previewOk(hm, role.id, csv, {}, zip);
    expect(preview.files.matched).toEqual([]);
    expect(preview.files.unmatched.map((f) => [f.name, f.rowIndexes])).toEqual([
      ["Ana Cruz Diaz - Resume.pdf", [0, 1]],
      ["Sam Riverado.pdf", []],
    ]);
    const done = await confirmOk(hm, role.id, csv, {}, zip, {});
    expect(done.files).toEqual({ attached: 0, skipped: [], leftOut: 2 });
    expect(await docs()).toHaveLength(0);
    expect(store.keys()).toHaveLength(0);
    const [event] = (await auditEvents()).filter((e) => e.action === "candidate.imported");
    expect(event.details).toMatchObject({ filesMatched: 0, filesAssigned: 0, filesLeftOut: 2, filesSkipped: 0 });
  });

  it("E02-REQ-66: a refused type and an oversize file are skipped with the cause and never attached; .pages too", async () => {
    const { hm, role } = await setup();
    const big = new Uint8Array(30 * 1024 * 1024);
    big.set(enc("%PDF-1.4"));
    const zip = zipOf([
      { path: "Applications/Sam Rivera intro.mp4", bytes: enc("video") },
      { path: "Applications/Sam Rivera resume.pdf", bytes: big },
    ]);
    const csv = csvOf("Sam Rivera,,,,,,,");
    const preview = await previewOk(hm, role.id, csv, {}, zip);
    expect(preview.files.skipped).toEqual([
      { name: "Sam Rivera intro.mp4", cause: "Not a PDF, Word, OpenDocument, text, HTML, JPEG or PNG file." },
      { name: "Sam Rivera resume.pdf", cause: "Larger than the 25 MB limit." },
    ]);
    const done = await confirmOk(hm, role.id, csv, {}, zip);
    expect(done.files.attached).toBe(0);
    expect(done.files.skipped.map((f) => f.name)).toEqual(["Sam Rivera intro.mp4", "Sam Rivera resume.pdf"]);
    expect(await docs()).toHaveLength(0);

    const second = await previewOk(hm, role.id, csvOf("Ana Cruz,,,,,,,"), {}, secondDriveZip());
    expect(second.files.skipped).toEqual([{ name: "Sam Rivera portfolio.pages", cause: "Not a PDF, Word, OpenDocument, text, HTML, JPEG or PNG file." }]);
    expect(second.files.unmatched.map((f) => f.name)).toEqual(["Sam Rivera headshot.jpeg"]);
    expect(MAX_DOCUMENT_BYTES).toBeLessThan(big.byteLength);
  });

  it("E02-REQ-67: an Indeed page with only markup is skipped “no visible text”; a page with text is kept", async () => {
    const { hm, role } = await setup();
    const zip = zipOf([
      { path: "Applications/sam-rivera-original-application.html", bytes: indeedPage("Sam Rivera") },
      { path: "Applications/ana-cruz-original-application.htm", bytes: enc("<html><head><script>x()</script></head><body><div><br></div></body></html>") },
    ]);
    const done = await confirmOk(hm, role.id, csvOf("Sam Rivera,,,,,,,", "Ana Cruz,,,,,,,"), {}, zip);
    expect(done.files).toEqual({ attached: 1, skipped: [{ name: "ana-cruz-original-application.htm", cause: "no visible text" }], leftOut: 0 });
    expect((await docs()).map((d) => d.fileName)).toEqual(["sam-rivera-original-application (Indeed application).txt"]);
  });

  it("E02-REQ-20, 68: .odt attaches by upload and from the ZIP; .html is refused on the profile", async () => {
    const { hm, role } = await setup();
    const zip = zipOf([{ path: "Applications/Sam Rivera - References.odt", bytes: ZIPPED("Sam") }]);
    await confirmOk(hm, role.id, csvOf("Sam Rivera,,,,,,,"), {}, zip);
    const [app] = await apps();
    expect(await uploadDocument(hm, app.id, { name: "Cover.odt", bytes: ZIPPED("Sam") })).toMatchObject({ ok: true });
    expect(await uploadDocument(hm, app.id, { name: "application.html", bytes: enc("<p>Hi</p>") })).toMatchObject({ ok: false, error: { code: "file_refused" } });
    expect((await listDocuments(hm, app.id)).map((d) => [d.fileName, d.mediaType])).toEqual([
      ["Sam Rivera - References.odt", "application/vnd.oasis.opendocument.text"],
      ["Cover.odt", "application/vnd.oasis.opendocument.text"],
    ]);
  });

  it("new applications only: a duplicate row's file is unmatched and never attached to the existing application", async () => {
    const { hm, role } = await setup();
    const existing = await addCandidateOk(hm, role.id, { name: "Tom Reyes", email: "tom@example.org" });
    const zip = zipOf([{ path: "Applications/Tom Reyes resume.pdf", bytes: PDF("Tom") }]);
    const csv = csvOf("Tom Reyes,tom@example.org,,,,,,", "Ana Cruz,,,,,,,");
    const preview = await previewOk(hm, role.id, csv, {}, zip);
    expect(preview.files.unmatched.map((f) => [f.name, f.rowIndexes])).toEqual([["Tom Reyes resume.pdf", []]]);
    await confirmOk(hm, role.id, csv, {}, zip);
    expect(await listDocuments(hm, existing)).toEqual([]);
    expect(await docs()).toHaveLength(0);
  });

  it("ZIP limits: 201 files are refused at preview and at confirm; a ZIP over 50 MB is refused at confirm and by the route", async () => {
    const { hm, role } = await setup();
    const many = zipOf(Array.from({ length: 201 }, (_, i) => ({ path: `Applications/f${i}.txt`, bytes: enc("x") })));
    const csv = csvOf("Sam Rivera,,,,,,,");
    expect(await previewImport(hm, role.id, { csv, entries: JSON.stringify(await entriesOf(many)) })).toMatchObject({
      ok: false,
      error: { code: "zip_refused", message: "The ZIP file holds more than 200 files. Download fewer files and try again." },
    });
    expect(await confirm(hm, role.id, csv, {}, many)).toMatchObject({ ok: false, error: { code: "zip_refused" } });
    expect(await confirm(hm, role.id, csv, {}, new Uint8Array(MAX_ZIP_BYTES + 1))).toMatchObject({
      ok: false,
      error: { code: "zip_refused", message: "The ZIP file is larger than the 50 MB limit. Download fewer files and try again." },
    });
    expect(await confirm(hm, role.id, csv, {}, enc("not a zip"))).toMatchObject({ ok: false, error: { code: "zip_refused" } });
    expect(await apps()).toHaveLength(0);
  });

  it("one file fails in storage: it is skipped “couldn't be stored”; the applications and other files stay", async () => {
    const { hm, role } = await setup();
    let puts = 0;
    const flaky: FileStore = {
      ...store,
      put: async (key, body, meta) => {
        puts += 1;
        if (puts === 2) throw new Error("R2 unavailable");
        await store.put(key, body, meta);
      },
    };
    setFileStoreForTests(flaky);
    const zip = zipOf([
      { path: "Applications/Sam Rivera resume.pdf", bytes: PDF("Sam") },
      { path: "Applications/Sam Rivera cover.pdf", bytes: PDF("Sam cover") },
      { path: "Applications/Ana Cruz resume.pdf", bytes: PDF("Ana") },
    ]);
    const done = await confirmOk(hm, role.id, csvOf("Sam Rivera,,,,,,,", "Ana Cruz,,,,,,,"), {}, zip);
    expect(done).toMatchObject({ imported: 2, files: { attached: 2, skipped: [{ name: "Sam Rivera cover.pdf", cause: "couldn't be stored" }], leftOut: 0 } });
    expect(await apps()).toHaveLength(2);
    expect((await docs()).map((d) => d.fileName).sort()).toEqual(["Ana Cruz resume.pdf", "Sam Rivera resume.pdf"]);
  });
});
