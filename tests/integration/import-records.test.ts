// An import that partly fails, the Drive folder, and who may import.

import { describe, expect, it, vi } from "vitest";
import { openImport, previewImport } from "@/data/access/import";
import { AccessRefusedError } from "@/data/access";
import { applicationDocument } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { auditEvents, nonIdDetails } from "./helpers";
import { driveCandidates, driveCsv, driveFiles, driveZip, indeedPage, UNMATCHED_FILES, zipOf } from "../fixtures/drive-folder";
import { PDF, ENUMS, csvOf, previewOk, confirm, confirmOk, setup, apps, docs, suiteHooks } from "./import-setup";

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

  it("F-R1: HTML-to-text throws for one page: that file is skipped, the saved import still answers with its counts, logged without names", async () => {
    const { hm, role } = await setup();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    faults.htmlThrowsOn = "Ana Cruz";
    const zip = zipOf([
      { path: "Applications/Sam Rivera resume.pdf", bytes: PDF("Sam") },
      { path: "Applications/ana-cruz-original-application.html", bytes: indeedPage("Ana Cruz") },
      { path: "Applications/sam-rivera-original-application.html", bytes: indeedPage("Sam Rivera") },
    ]);
    const done = await confirmOk(hm, role.id, csvOf("Sam Rivera,,,,,,,", "Ana Cruz,,,,,,,"), {}, zip);
    expect(done).toMatchObject({
      imported: 2,
      files: { attached: 2, skipped: [{ name: "ana-cruz-original-application.html", cause: "couldn't be stored" }], leftOut: 0 },
    });
    expect(done.documentIds).toHaveLength(2);
    expect(await apps()).toHaveLength(2);
    expect((await docs()).map((d) => d.fileName).sort()).toEqual(["Sam Rivera resume.pdf", "sam-rivera-original-application (Indeed application).txt"]);
    const logged = JSON.stringify(errors.mock.calls);
    expect(logged).toContain("import.file_failed");
    expect(logged).not.toMatch(/Ana|Cruz|ana-cruz/);
  });

  it("the Drive folder: 64 files, 61 matched, 3 to assign or leave out; Marina's page assigned; profiles hold their documents", async () => {
    const { hm, role, stages } = await setup();
    const zip = driveZip();
    const csv = { text: driveCsv(), name: "export.csv" };
    const names = [...new Set(driveCandidates().map((c) => c.stage.toLowerCase()))];
    const choices = { stages: Object.fromEntries(names.map((n, i) => [n, stages[i % stages.length].id])), outcomes: { declined: "declined" } };
    const preview = await previewOk(hm, role.id, csv, choices, zip);
    expect(preview.files.matched).toHaveLength(61);
    expect(preview.files.unmatched.map((f) => f.name).sort()).toEqual([...UNMATCHED_FILES].sort());
    expect(preview.files.skipped).toEqual([]);
    const marina = preview.rows.find((r) => r.name === "Marina Solis-Hartwell")!;
    const done = await confirmOk(hm, role.id, csv, choices, zip, { "marina-hartwell-original-application.HTML": marina.index });
    expect(done).toMatchObject({ imported: 38, skippedRows: 0, files: { attached: 62, skipped: [], leftOut: 2 } });
    expect(await docs()).toHaveLength(62);
    expect((await docs()).filter((d) => d.mediaType === "text/plain")).toHaveLength(33); // 32 Indeed pages + 1 .txt
    expect(driveFiles()).toHaveLength(64);
  });

  it("E02-REQ-43, 50, 42: an interviewer is refused and recorded; an admin imports; candidate.imported and document.uploaded carry ids and counts only", async () => {
    const { interviewer, admin, role } = await setup();
    const csv = csvOf("Sam Rivera,sam@example.org,,,,,,");
    await expect(openImport(interviewer, role.id)).rejects.toBeInstanceOf(AccessRefusedError);
    expect(await previewImport(interviewer, role.id, { csv })).toEqual({ ok: false, error: { code: "forbidden", message: "Only the hiring manager can do that." } });
    expect(await confirm(interviewer, role.id, csv)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const refusals = (await auditEvents()).filter((e) => e.outcome === "refused");
    expect(refusals.map((e) => [e.action, e.actorUserId, e.recordId, e.details])).toEqual([
      ["role.viewed", interviewer.userId, role.id, { permission: "candidate.import" }],
      ["candidate.import_previewed", interviewer.userId, role.id, { permission: "candidate.import" }],
      ["candidate.imported", interviewer.userId, role.id, { permission: "candidate.import" }],
    ]);
    expect(await apps()).toHaveLength(0);

    expect(await openImport(admin, role.id)).toMatchObject({ id: role.id, title: "Worship Director", status: "open" });
    const zip = zipOf([{ path: "Applications/Sam Rivera resume.pdf", bytes: PDF("Sam") }]);
    const done = await confirmOk(admin, role.id, csv, {}, zip);
    expect(done).toMatchObject({ imported: 1, files: { attached: 1 } });
    const [app] = await apps();
    const events = (await auditEvents()).filter((e) => e.outcome === "allowed" && (e.action === "candidate.imported" || e.action === "document.uploaded"));
    expect(events.map((e) => [e.action, e.actorUserId])).toEqual([
      ["candidate.imported", admin.userId],
      ["document.uploaded", admin.userId],
    ]);
    expect(events[0]).toMatchObject({ recordType: "role", recordId: role.id });
    expect(events[0].details).toEqual({
      createdApplicationIds: [app.id],
      rowCount: 1,
      createdCount: 1,
      linkedCount: 0,
      skippedCount: 0,
      filesMatched: 1,
      filesAssigned: 0,
      filesLeftOut: 0,
      filesSkipped: 0,
    });
    for (const e of await auditEvents()) expect(nonIdDetails(e.details, ENUMS), e.action).toEqual([]);
    const [link] = await getDb().select().from(applicationDocument);
    expect(link.applicationId).toBe(app.id);
  });
});
