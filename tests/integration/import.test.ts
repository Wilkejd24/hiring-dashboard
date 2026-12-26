import { readFile } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as importRoute } from "@/app/imports/[roleId]/route";
import { getApplication } from "@/data/access/candidates";
import { uploadDocument, listDocuments } from "@/data/access/documents";
import { confirmImport } from "@/data/access/import-confirm"; import { IMPORT_FAILED_MESSAGE, IMPORT_MAY_HAVE_SAVED, openImport, previewImport } from "@/data/access/import";
import { searchCandidates } from "@/data/access/search";
import { changeRoleStatus, createRole, getRole, saveStages } from "@/data/access/roles";
import { AccessRefusedError } from "@/data/access";
import { documentMediaTypes, MAX_DOCUMENT_BYTES } from "@/data/core/document-types";
import { MAX_ZIP_BYTES } from "@/data/core/import-zip-rules"; import { SKIP_STAGE } from "@/data/core/import-values";
import { document, documentText, person } from "@/data/core/schema";
import { application, applicationDocument, applicationHistory } from "@/data/hiring/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests, type FileStore } from "@/data/platform/files";
import { setOcrServiceForTests } from "@/data/platform/ocr";
import { buildDocx } from "@/tests/fixtures/docx";
import { buildPdf } from "@/tests/fixtures/pdf";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase, signIn, ownerDb } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { driveCandidates, driveCsv, driveFiles, driveZip, fixtureBytes, indeedPage, secondDriveZip, UNMATCHED_FILES, zipOf } from "../fixtures/drive-folder";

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

const { PDF, ZIPPED, enc } = fixtureBytes;
const HEADER = "name,email address,phone,source,stage,outcome,decision date,screening sort";
const ENUMS = new Set<string>([...documentMediaTypes, "candidate.import", "draft", "open", "closed", "filled", "on_hold", "imported", "added"]);

type Actor = Parameters<typeof previewImport>[0];
type Choices = { stages?: Record<string, string>; outcomes?: Record<string, string> };

const csvOf = (...rows: string[]) => ({ text: `${[HEADER, ...rows].join("\n")}\n`, name: "export.csv" });
const entriesOf = (zip: Uint8Array) => {
  // The browser's listing: the same code the server uses.
  return import("@/data/core/import-zip").then((m) => m.listZip(zip));
};

async function previewOk(actor: Actor, roleId: string, csv: { text: string; name: string }, choices: Choices = {}, zip?: Uint8Array) {
  const result = await previewImport(actor, roleId, {
    csv,
    choices: JSON.stringify(choices),
    entries: JSON.stringify(zip ? await entriesOf(zip) : []),
  });
  if (!result.ok) throw new Error(`preview failed: ${JSON.stringify(result)}`);
  return result.data;
}

function confirm(actor: Actor, roleId: string, csv: { text: string; name: string }, choices: Choices = {}, zip: Uint8Array | null = null, assignments: Record<string, number> = {}) {
  return confirmImport(actor, roleId, { csv, choices: JSON.stringify(choices), assignments: JSON.stringify(assignments), zip });
}

async function confirmOk(...args: Parameters<typeof confirm>) {
  const result = await confirm(...args);
  if (!result.ok) throw new Error(`confirm failed: ${JSON.stringify(result)}`);
  return result.data;
}

async function people() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const interviewer = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  return { hm, interviewer, admin };
}

async function stagesOf(actor: Actor, roleId: string) {
  const page = await getRole(actor, roleId);
  return page!.role.currentVersion.definition.stages;
}

async function setup() {
  const who = await people();
  const role = await openRole(who.hm, "Worship Director");
  const stages = await stagesOf(who.hm, role.id);
  return { ...who, role, stages };
}

const apps = () => getDb().select().from(application);
const docs = () => getDb().select().from(document);

let store: ReturnType<typeof memoryFileStore>;

describe("import (story 2.4)", () => {
  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
  });
  afterEach(() => {
    setFileStoreForTests(null);
    setAfterResponseForTests(null);
    setOcrServiceForTests(undefined);
    faults.htmlThrowsOn = null;
    faults.confirmThrows = false;
    vi.restoreAllMocks();
  });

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
