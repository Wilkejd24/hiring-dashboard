// The import's route.

import { describe, expect, it, vi } from "vitest";
import { POST as importRoute } from "@/app/imports/[roleId]/route";
import { getApplication } from "@/data/access/candidates";
import { IMPORT_FAILED_MESSAGE, IMPORT_MAY_HAVE_SAVED } from "@/data/access/import";
import { searchCandidates } from "@/data/access/search";
import { MAX_ZIP_BYTES } from "@/data/core/import-zip-rules";
import { document, documentText } from "@/data/core/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { setOcrServiceForTests } from "@/data/platform/ocr";
import { buildDocx } from "@/tests/fixtures/docx";
import { buildPdf } from "@/tests/fixtures/pdf";
import { auditEvents, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { indeedPage, zipOf } from "../fixtures/drive-folder";
import { PDF, enc, csvOf, entriesOf, setup, apps, suiteHooks } from "./import-setup";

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

  describe("route POST /imports/<roleId>", () => {
    const post = async (roleId: string, headers: Record<string, string>, fields: Record<string, string | File>) => {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) form.append(k, v);
      const encoded = new Response(form);
      const body = await encoded.arrayBuffer();
      return importRoute(
        new Request(`${TEST_BASE_URL}/imports/${roleId}`, {
          method: "POST",
          headers: { host: "localhost:3000", "content-type": encoded.headers.get("content-type")!, "content-length": String(body.byteLength), ...headers },
          body,
        }),
        { params: Promise.resolve({ roleId }) },
      );
    };
    const csvFile = (text: string) => new File([text], "export.csv", { type: "text/csv" });

    it("same-origin and signed in; preview then confirm with the ZIP; an interviewer gets 403", async () => {
      const { role } = await setup();
      const cookie = await signIn("hm@example.org");
      const text = csvOf("Sam Rivera,,,,,,,").text;
      expect((await post(role.id, { cookie, origin: "https://evil.example" }, { step: "preview", csv: csvFile(text) })).status).toBe(403);
      expect((await post(role.id, { origin: TEST_BASE_URL }, { step: "preview", csv: csvFile(text) })).status).toBe(401);
      expect((await post(role.id, { cookie, origin: TEST_BASE_URL }, { step: "preview" })).status).toBe(400);

      const zip = zipOf([{ path: "Applications/Sam Rivera resume.pdf", bytes: PDF("Sam") }]);
      const preview = await post(role.id, { cookie, origin: TEST_BASE_URL }, { step: "preview", csv: csvFile(text), entries: JSON.stringify(await entriesOf(zip)) });
      expect(preview.status).toBe(200);
      expect(await preview.json()).toMatchObject({ ok: true, data: { counts: { create: 1 }, files: { matched: [{ name: "Sam Rivera resume.pdf", rowIndex: 0 }] } } });
      expect(await apps()).toHaveLength(0);

      const confirmed = await post(role.id, { cookie, origin: TEST_BASE_URL }, {
        step: "confirm",
        csv: csvFile(text),
        zip: new File([zip as Uint8Array<ArrayBuffer>], "Applications-1.zip", { type: "application/zip" }),
        assignments: "{}",
      });
      expect(confirmed.status).toBe(200);
      expect(await confirmed.json()).toMatchObject({ ok: true, data: { imported: 1, files: { attached: 1 } } });

      const chad = await signIn("chad@example.org");
      expect((await post(role.id, { cookie: chad, origin: TEST_BASE_URL }, { step: "preview", csv: csvFile(text) })).status).toBe(403);
    });

    it("refuses a body without a length or over the ZIP limit before reading it", async () => {
      const { role } = await setup();
      const cookie = await signIn("hm@example.org");
      const response = await importRoute(
        new Request(`${TEST_BASE_URL}/imports/${role.id}`, {
          method: "POST",
          headers: { host: "localhost:3000", cookie, origin: TEST_BASE_URL, "content-length": String(MAX_ZIP_BYTES + 3 * 1024 * 1024) },
          body: "x",
        }),
        { params: Promise.resolve({ roleId: role.id }) },
      );
      expect(response.status).toBe(413);
      const chunked = await importRoute(
        new Request(`${TEST_BASE_URL}/imports/${role.id}`, { method: "POST", headers: { host: "localhost:3000", cookie, origin: TEST_BASE_URL }, body: "x" }),
        { params: Promise.resolve({ roleId: role.id }) },
      );
      expect(chunked.status).toBe(411);
    });

    /** A request with raw headers and body, to the URL with `query`. */
    const raw = (roleId: string, query: string, headers: Record<string, string>, body: BodyInit) =>
      importRoute(
        new Request(`${TEST_BASE_URL}/imports/${roleId}${query}`, {
          method: "POST",
          headers: { host: "localhost:3000", origin: TEST_BASE_URL, ...headers },
          body,
          duplex: "half",
        } as RequestInit),
        { params: Promise.resolve({ roleId }) },
      );
    const stream = () => new ReadableStream({ start: (c) => (c.enqueue(new Uint8Array(8)), c.close()) });
    const garbage = enc("not a multipart body");
    const oversize = { "content-length": String(MAX_ZIP_BYTES + 3 * 1024 * 1024), "content-type": "multipart/form-data; boundary=x" };
    const badForm = { "content-length": String(garbage.byteLength), "content-type": "multipart/form-data; boundary=x" };

    it("E02-REQ-43, F-R4: an interviewer's oversize, length-less or malformed import is refused (403) unread, one refusal each, named by ?step", async () => {
      const { interviewer, role } = await setup();
      const chad = await signIn("chad@example.org");
      const refusals = async () => (await auditEvents()).filter((e) => e.outcome === "refused");
      const cases: [string, string, Record<string, string>, () => BodyInit, string][] = [
        ["oversize preview", "?step=preview", oversize, () => "x", "candidate.import_previewed"],
        ["oversize confirm", "?step=confirm", oversize, () => "x", "candidate.imported"],
        ["oversize, no step", "", oversize, () => "x", "candidate.imported"],
        ["oversize, unknown step", "?step=other", oversize, () => "x", "candidate.imported"],
        ["no length preview", "?step=preview", {}, stream, "candidate.import_previewed"],
        ["no length confirm", "?step=confirm", {}, stream, "candidate.imported"],
        ["bad form preview", "?step=preview", badForm, () => garbage, "candidate.import_previewed"],
        ["bad form confirm", "?step=confirm", badForm, () => garbage, "candidate.imported"],
      ];
      for (const [what, query, headers, body, action] of cases) {
        const before = (await refusals()).length;
        const response = await raw(role.id, query, { cookie: chad, ...headers }, body());
        expect(response.status, what).toBe(403);
        expect(await response.json(), what).toEqual({ ok: false, error: { code: "forbidden", message: "Only the hiring manager can do that." } });
        expect((await refusals()).slice(before), what).toMatchObject([
          { action, actorUserId: interviewer.userId, recordType: "role", recordId: role.id, details: { permission: "candidate.import" } },
        ]);
      }
      expect(await apps()).toHaveLength(0);
    });

    it("INV-9: the hiring manager's oversize, length-less or malformed import answers as before and records nothing", async () => {
      const { role } = await setup();
      const cookie = await signIn("hm@example.org");
      const before = (await auditEvents()).length;
      expect((await raw(role.id, "?step=confirm", { cookie, ...oversize }, "x")).status).toBe(413);
      expect((await raw(role.id, "?step=preview", { cookie }, stream())).status).toBe(411);
      expect((await raw(role.id, "?step=preview", { cookie, ...badForm }, garbage)).status).toBe(400);
      expect(await auditEvents()).toHaveLength(before);
    });

    it("a hiring manager's import through the route records only the import's own events (no extra refusal or check)", async () => {
      const { hm, role } = await setup();
      const cookie = await signIn("hm@example.org");
      const text = csvOf("Sam Rivera,,,,,,,").text;
      const zip = zipOf([{ path: "Applications/Sam Rivera resume.pdf", bytes: PDF("Sam") }]);
      const before = (await auditEvents()).length;
      expect((await post(role.id, { cookie, origin: TEST_BASE_URL }, { step: "preview", csv: csvFile(text), entries: JSON.stringify(await entriesOf(zip)) })).status).toBe(200);
      const confirmed = await post(role.id, { cookie, origin: TEST_BASE_URL }, {
        step: "confirm",
        csv: csvFile(text),
        zip: new File([zip as Uint8Array<ArrayBuffer>], "Applications-1.zip", { type: "application/zip" }),
        assignments: "{}",
      });
      expect(confirmed.status).toBe(200);
      expect((await auditEvents()).slice(before).map((e) => [e.action, e.outcome, e.actorUserId])).toEqual([
        ["candidate.import_previewed", "allowed", hm.userId],
        ["candidate.imported", "allowed", hm.userId],
        ["document.uploaded", "allowed", hm.userId],
      ]);
    });

    it("F-R1: an HTML-to-text throw after the save answers 200 with the counts and that file skipped", async () => {
      const { role } = await setup();
      const cookie = await signIn("hm@example.org");
      vi.spyOn(console, "error").mockImplementation(() => {});
      faults.htmlThrowsOn = "Sam Rivera";
      const zip = zipOf([
        { path: "Applications/Sam Rivera resume.pdf", bytes: PDF("Sam") },
        { path: "Applications/sam-rivera-original-application.html", bytes: indeedPage("Sam Rivera") },
      ]);
      const response = await post(role.id, { cookie, origin: TEST_BASE_URL }, {
        step: "confirm",
        csv: csvFile(csvOf("Sam Rivera,,,,,,,").text),
        zip: new File([zip as Uint8Array<ArrayBuffer>], "Applications-1.zip", { type: "application/zip" }),
        assignments: "{}",
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        ok: true,
        data: { imported: 1, files: { attached: 1, skipped: [{ name: "sam-rivera-original-application.html", cause: "couldn't be stored" }] } },
      });
    });

    it("F-R1: an unexpected throw once the save was tried answers 500 “may have saved”, never “Nothing was imported”", async () => {
      const { role } = await setup();
      const cookie = await signIn("hm@example.org");
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      faults.confirmThrows = true;
      const response = await post(role.id, { cookie, origin: TEST_BASE_URL }, { step: "confirm", csv: csvFile(csvOf("Sam Rivera,,,,,,,").text), assignments: "{}" });
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ ok: false, error: { code: "save_failed", message: IMPORT_MAY_HAVE_SAVED } });
      expect(IMPORT_MAY_HAVE_SAVED).toBe("The import may have saved. Check the role's candidate list before trying again.");
      expect(IMPORT_MAY_HAVE_SAVED).not.toBe(IMPORT_FAILED_MESSAGE);
      expect(JSON.stringify(errors.mock.calls)).not.toContain("Sam Rivera");
    });

    it("F-R6, E02-REQ-32, 37: the route's extraction task makes an imported PDF, .docx and Indeed page searchable; history names the hiring manager", async () => {
      const { hm, role } = await setup();
      setOcrServiceForTests(null);
      const tasks: AfterResponseTask[] = [];
      setAfterResponseForTests((task) => tasks.push(task));
      const cookie = await signIn("hm@example.org");
      const zip = zipOf([
        { path: "Applications/Sam Rivera resume.pdf", bytes: buildPdf([{ text: "Sam Rivera resume. Led bilingual youth retreats at three churches." }]) },
        { path: "Applications/Ana Cruz cover letter.docx", bytes: buildDocx("Cover letter\nI coordinated the summer camp kitchen for six seasons.") },
        { path: "Applications/ben-hale-original-application.html", bytes: indeedPage("Ben Hale") },
      ]);
      const response = await post(role.id, { cookie, origin: TEST_BASE_URL }, {
        step: "confirm",
        csv: csvFile(csvOf("Sam Rivera,,,,,,,", "Ana Cruz,,,,,,,", "Ben Hale,,,,,,,").text),
        zip: new File([zip as Uint8Array<ArrayBuffer>], "Applications-1.zip", { type: "application/zip" }),
        assignments: "{}",
      });
      expect(response.status).toBe(200);
      const body = (await response.json()) as { ok: true; data: { imported: number; files: { attached: number }; documentIds: string[] } };
      expect(body.data).toMatchObject({ imported: 3, files: { attached: 3 } });

      // The answer came first; the text is pending until the captured task runs.
      expect(tasks).toHaveLength(1);
      expect((await getDb().select().from(documentText)).map((r) => r.status)).toEqual(["pending", "pending", "pending"]);
      await tasks[0]();
      const texts = await getDb().select().from(documentText);
      expect(texts.map((r) => r.documentId).sort()).toEqual([...body.data.documentIds].sort());
      expect(texts.every((r) => r.status === "searchable")).toBe(true);

      // E02-REQ-32: each profile's history holds the document entry with the hiring manager as actor.
      const byName = new Map((await getDb().select().from(document)).map((d) => [d.fileName, d]));
      expect([...byName.keys()].sort()).toEqual(["Ana Cruz cover letter.docx", "Sam Rivera resume.pdf", "ben-hale-original-application (Indeed application).txt"]);
      for (const a of await apps()) {
        const profile = (await getApplication(hm, a.id))!;
        expect(profile.history.filter((h) => h.kind === "document_added"), a.id).toEqual([expect.objectContaining({ actorUserId: hm.userId, to: expect.any(String) })]);
      }

      // E02-REQ-37: a word from each imported file finds its candidate.
      const found = async (q: string) => {
        const result = await searchCandidates(hm, { q });
        if (!result.ok || result.data.status !== "done") throw new Error(`search failed: ${JSON.stringify(result)}`);
        return result.data.results.map((r) => r.name);
      };
      expect(await found("bilingual")).toEqual(["Sam Rivera"]);
      expect(await found("kitchen")).toEqual(["Ana Cruz"]);
      expect(await found("Spanish")).toEqual(["Ben Hale"]);
    });
  });
});
