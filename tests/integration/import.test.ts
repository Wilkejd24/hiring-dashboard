// Which rows are imported, and what is saved for each.

import { readFile } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { uploadDocument } from "@/data/access/documents";
import { IMPORT_FAILED_MESSAGE, previewImport } from "@/data/access/import";
import { changeRoleStatus, createRole, getRole, saveStages } from "@/data/access/roles";
import { SKIP_STAGE } from "@/data/core/import-values";
import { person } from "@/data/core/schema";
import { application, applicationHistory } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { addCandidateOk, auditEvents, openRole, ownerDb } from "./helpers";
import { driveCandidates, driveCsv, driveZip } from "../fixtures/drive-folder";
import { ZIPPED, csvOf, previewOk, confirm, confirmOk, people, stagesOf, setup, apps, docs, store, suiteHooks } from "./import-setup";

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

  it("migration 0007: the media type check now allows .odt", async () => {
    const journal = JSON.parse(await readFile("db/migrations/meta/_journal.json", "utf8")) as { entries: { idx: number; tag: string }[] };
    expect(journal.entries.find((e: { tag: string }) => e.tag === "0007_odt_documents")).toMatchObject({ idx: 6 });
    const sqlText = await readFile("db/migrations/0007_odt_documents.sql", "utf8");
    expect(sqlText).toContain('DROP CONSTRAINT "document_media_type_allowed"');
    expect(sqlText).toContain("'application/vnd.oasis.opendocument.text'");
    const { hm, role } = await setup();
    const applicationId = await addCandidateOk(hm, role.id, { name: "Sam Rivera" });
    expect(await uploadDocument(hm, applicationId, { name: "References.odt", bytes: ZIPPED("Sam") })).toMatchObject({
      ok: true,
      data: { mediaType: "application/vnd.oasis.opendocument.text" },
    });
  });

  it("E02-REQ-33: Draft refused; Open accepted; a Closed role takes rows with an outcome and skips the others", async () => {
    const { hm } = await people();
    const draft = await createRole(hm, { title: "Draft role" });
    if (!draft.ok) throw new Error("no draft");
    const csv = csvOf("Ana Cruz,,,,,,,", "Ben Hale,,,,,Declined,2025-05-01,");
    expect(await previewImport(hm, draft.data.id, { csv })).toMatchObject({ ok: false, error: { code: "role_not_accepting", message: "Open the role to import candidates." } });
    expect(await confirm(hm, draft.data.id, csv, { outcomes: { declined: "declined" } })).toMatchObject({ ok: false, error: { code: "role_not_accepting" } });

    const open = await openRole(hm, "Open role");
    expect((await previewOk(hm, open.id, csv, { outcomes: { declined: "declined" } })).counts).toEqual({ create: 2, linked: 0, skipped: 0 });

    const closed = await openRole(hm, "Closed role");
    expect(await changeRoleStatus(hm, closed.id, { to: "closed", attachmentCount: "0" })).toMatchObject({ ok: true });
    const preview = await previewOk(hm, closed.id, csv, { outcomes: { declined: "declined" } });
    expect(preview.rows.map((r) => [r.name, r.status, r.cause])).toEqual([
      ["Ana Cruz", "skipped", "no outcome; this role is closed"],
      ["Ben Hale", "create", null],
    ]);
    const done = await confirmOk(hm, closed.id, csv, { outcomes: { declined: "declined" } });
    expect(done).toMatchObject({ imported: 1, skippedRows: 1, roleTitle: "Closed role" });
    const [ben] = await apps();
    expect(ben).toMatchObject({ roleId: closed.id, origin: "imported", outcome: "declined", decidedAt: new Date("2025-05-01T12:00:00Z") });
  });

  it("E02-REQ-57: stages and outcomes go where the hiring manager matched them; an unchosen menu is refused", async () => {
    const { hm, role, stages } = await setup();
    const csv = csvOf("Ana Cruz,,,,Questionnaire sent,,,", "Ben Hale,,,,Video intro received,Not selected,,", "Cy Diaz,,,,Applied,Hired,,");
    expect(await previewImport(hm, role.id, { csv, choices: JSON.stringify({ stages: { "questionnaire sent": stages[0].id } }) })).toMatchObject({
      ok: false,
      error: { code: "choices_incomplete", message: "Choose a stage for “Video intro received”." },
    });
    const choices = {
      stages: { "questionnaire sent": stages[0].id, "video intro received": stages[1].id, applied: stages[0].id },
      outcomes: { "not selected": "declined", hired: "hired" },
    };
    expect(await previewImport(hm, role.id, { csv, choices: JSON.stringify({ ...choices, outcomes: { hired: "hired" } }) })).toMatchObject({
      ok: false,
      error: { code: "choices_incomplete", message: "Choose an outcome for “Not selected”." },
    });
    expect(await previewImport(hm, role.id, { csv, choices: JSON.stringify({ ...choices, stages: { ...choices.stages, applied: "0193b0a4-7c1e-7000-8000-000000000000" } }) })).toMatchObject({
      ok: false,
      error: { code: "stages_changed" },
    });
    const preview = await previewOk(hm, role.id, csv, choices);
    expect(preview.rows.map((r) => [r.name, r.stage?.name, r.outcome])).toEqual([
      ["Ana Cruz", stages[0].name, null],
      ["Ben Hale", stages[1].name, "declined"],
      ["Cy Diaz", stages[0].name, "hired"],
    ]);
    await confirmOk(hm, role.id, csv, choices);
    const rows = await getDb().select({ name: person.name, stageId: application.stageId, outcome: application.outcome, reason: application.outcomeReason }).from(application).innerJoin(person, eq(person.id, application.personId));
    expect(rows.sort((a, b) => a.name.localeCompare(b.name))).toEqual([
      { name: "Ana Cruz", stageId: stages[0].id, outcome: null, reason: null },
      { name: "Ben Hale", stageId: stages[1].id, outcome: "declined", reason: "Imported: “Not selected”" },
      { name: "Cy Diaz", stageId: stages[0].id, outcome: "hired", reason: "Imported: “Hired”" },
    ]);
  });

  it("no stage column: every row goes to the role's first stage", async () => {
    const { hm, role, stages } = await setup();
    await confirmOk(hm, role.id, { text: "name\nAna Cruz\nBen Hale\n", name: "a.csv" });
    expect((await apps()).map((a) => a.stageId)).toEqual([stages[0].id, stages[0].id]);
  });

  it("E02-REQ-34: preview and cancel save nothing (no application, person or document)", async () => {
    const { hm, role } = await setup();
    const zip = driveZip();
    const read = driveCandidates();
    const stageNames = [...new Set(read.map((c) => c.stage.toLowerCase()))];
    const stages = await stagesOf(hm, role.id);
    const choices = { stages: Object.fromEntries(stageNames.map((s) => [s, stages[1].id])), outcomes: { declined: "declined" } };
    const preview = await previewOk(hm, role.id, { text: driveCsv(), name: "export.csv" }, choices, zip);
    expect(preview.counts.create).toBe(38);
    // The hiring manager cancels at review.
    expect(await apps()).toHaveLength(0);
    expect(await getDb().select().from(person)).toHaveLength(0);
    expect(await docs()).toHaveLength(0);
    expect(store.keys()).toHaveLength(0);
    const events = (await auditEvents()).filter((e) => e.action.startsWith("candidate."));
    expect(events.map((e) => [e.action, e.outcome, e.recordId])).toEqual([["candidate.import_previewed", "allowed", role.id]]);
    expect(events[0].details).toEqual({ rowCount: 38, createCount: 38, linkedCount: 0, skippedCount: 0, filesMatched: 61, filesUnmatched: 3, filesSkipped: 0 });
  });

  it("E02-REQ-35: rows with no name or an unmatched stage are skipped with the cause", async () => {
    const { hm, role, stages } = await setup();
    const csv = csvOf(",nobody@example.org,,,Applied,,,", "Rosa Diaz,,,,On ice,,,", "Tom Reyes,,,,Applied,,,");
    const preview = await previewOk(hm, role.id, csv, { stages: { applied: stages[0].id, "on ice": SKIP_STAGE } });
    expect(preview.rows.map((r) => [r.line, r.status, r.cause])).toEqual([
      [2, "skipped", "no name"],
      [3, "skipped", "stage “On ice” not matched"],
      [4, "create", null],
    ]);
    expect(await confirmOk(hm, role.id, csv, { stages: { applied: stages[0].id, "on ice": SKIP_STAGE } })).toMatchObject({ imported: 1, skippedRows: 2 });
  });

  it("E02-REQ-58: same-person linking and duplicate refusal per row", async () => {
    const { hm, role } = await setup();
    const other = await openRole(hm, "Youth Pastor");
    await addCandidateOk(hm, other.id, { name: "Sam Rivera", email: "sam@example.org" });
    await addCandidateOk(hm, role.id, { name: "Tom Reyes", email: "tom@example.org" });
    const csv = csvOf("Sam Rivera,SAM@example.org,,,,,,", "Tom Reyes,tom@example.org,,,,,,", "Ana Cruz,ana@example.org,,,,,,", "Ana C.,Ana@Example.org,,,,,,");
    const preview = await previewOk(hm, role.id, csv);
    expect(preview.rows.map((r) => [r.name, r.status, r.cause, r.linkedPerson?.otherRoles ?? null])).toEqual([
      ["Sam Rivera", "linked", null, ["Youth Pastor"]],
      ["Tom Reyes", "skipped", "already in this role", null],
      ["Ana Cruz", "create", null, null],
      ["Ana C.", "skipped", "already in this role", null],
    ]);
    expect(preview.counts).toEqual({ create: 1, linked: 1, skipped: 2 });
    const done = await confirmOk(hm, role.id, csv);
    expect(done).toMatchObject({ imported: 2, skippedRows: 2 });
    const people = await getDb().select().from(person);
    expect(people.map((p) => p.email).sort()).toEqual(["ana@example.org", "sam@example.org", "tom@example.org"]);
    const sams = await getDb().select().from(application).where(eq(application.personId, people.find((p) => p.email === "sam@example.org")!.id));
    expect(sams).toHaveLength(2);
  });

  it("E02-REQ-36, 07: confirmed applications are Imported, on the current setup version (2), with stage and outcome; one history entry, not backdated", async () => {
    const { hm, role } = await setup();
    const v1 = await stagesOf(hm, role.id);
    const saved = await saveStages(hm, role.id, { formatVersion: 1, stages: [...v1, { id: "0193b0a4-7c1e-7000-8000-0000000000aa", name: "Reference check" }] });
    expect(saved).toMatchObject({ ok: true, data: { version: { version: 2 } } });
    const csv = csvOf("Ana Cruz,,(616) 555-0100,Indeed,Reference check,,,Advance", "Ben Hale,,,,Reference check,Declined,2025-05-01,Pass");
    const before = new Date();
    await confirmOk(hm, role.id, csv, { stages: { "reference check": "0193b0a4-7c1e-7000-8000-0000000000aa" }, outcomes: { declined: "declined" } });
    const rows = await apps();
    const v2 = (await getRole(hm, role.id))!.role.currentVersion;
    expect(v2.version).toBe(2);
    for (const a of rows) {
      expect(a).toMatchObject({ origin: "imported", setupVersionId: v2.id, stageId: "0193b0a4-7c1e-7000-8000-0000000000aa", createdBy: hm.userId });
    }
    const history = await getDb().select().from(applicationHistory);
    expect(history).toHaveLength(2);
    for (const h of history) {
      expect(h).toMatchObject({ kind: "imported", actorUserId: hm.userId });
      expect(h.occurredAt.getTime()).toBeGreaterThanOrEqual(before.getTime() - 1000);
    }
  });

  it("E02-REQ-36: a database failure keeps nothing and answers “Nothing was imported. Try again.”", async () => {
    const { hm, role } = await setup();
    await ownerDb().execute(sql`create or replace function test_fail_import() returns trigger language plpgsql as $$ begin if new.source = 'boom' then raise exception 'test failure'; end if; return new; end $$`);
    await ownerDb().execute(sql`create trigger test_fail_import before insert on application for each row execute function test_fail_import()`);
    try {
      const result = await confirm(hm, role.id, csvOf("Ana Cruz,,,,,,,", "Ben Hale,,,boom,,,,"));
      expect(result).toEqual({ ok: false, error: { code: "save_failed", message: IMPORT_FAILED_MESSAGE } });
    } finally {
      await ownerDb().execute(sql`drop trigger if exists test_fail_import on application`);
      await ownerDb().execute(sql`drop function if exists test_fail_import()`);
    }
    expect(await apps()).toHaveLength(0);
    expect(await getDb().select().from(person)).toHaveLength(0);
    expect((await auditEvents()).filter((e) => e.action === "candidate.imported")).toHaveLength(0);
  });

  it("E02-REQ-62: Advance, Maybe, Pass and blank become Strong, Maybe, Not a fit and unrated; another value skips the row", async () => {
    const { hm, role } = await setup();
    const csv = csvOf("A One,,,,,,,Advance", "B Two,,,,,,,maybe", "C Three,,,,,,,PASS", "D Four,,,,,,,", "E Five,,,,,,,Top pick");
    const preview = await previewOk(hm, role.id, csv);
    expect(preview.rows.map((r) => [r.rating, r.cause])).toEqual([
      ["strong", null],
      ["maybe", null],
      ["not_a_fit", null],
      [null, null],
      [null, "screening sort “Top pick” not known"],
    ]);
    await confirmOk(hm, role.id, csv);
    const ratings = await getDb().select({ name: person.name, rating: application.rating }).from(application).innerJoin(person, eq(person.id, application.personId));
    expect(Object.fromEntries(ratings.map((r) => [r.name, r.rating]))).toEqual({ "A One": "strong", "B Two": "maybe", "C Three": "not_a_fit", "D Four": null });
  });

  it("E02-REQ-65: a row's decision date becomes decided_at; none takes the import time; an unreadable date skips the row", async () => {
    const { hm, role } = await setup();
    const csv = csvOf("Ana Cruz,,,,,Declined,2025-05-01,", "Ben Hale,,,,,Declined,,", "Cy Diaz,,,,,Declined,5/2/2025,", "Dee Fox,,,,,Declined,May 3,");
    const preview = await previewOk(hm, role.id, csv, { outcomes: { declined: "declined" } });
    expect(preview.rows.map((r) => [r.decisionDate, r.cause])).toEqual([
      ["2025-05-01", null],
      [null, null],
      ["2025-05-02", null],
      [null, "decision date “May 3” can't be read"],
    ]);
    const before = Date.now();
    await confirmOk(hm, role.id, csv, { outcomes: { declined: "declined" } });
    const rows = await getDb().select({ name: person.name, decidedAt: application.decidedAt }).from(application).innerJoin(person, eq(person.id, application.personId));
    const by = Object.fromEntries(rows.map((r) => [r.name, r.decidedAt!]));
    expect(by["Ana Cruz"]).toEqual(new Date("2025-05-01T12:00:00Z"));
    expect(by["Cy Diaz"]).toEqual(new Date("2025-05-02T12:00:00Z"));
    expect(by["Ben Hale"].getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(Object.keys(by)).toHaveLength(3);
  });
});
