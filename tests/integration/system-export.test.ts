import { eq, sql } from "drizzle-orm";
import { strFromU8, unzipSync } from "fflate";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/(staff)/records/export/system/route";
import { exportCandidate, exportSystem } from "@/data/access/exports";
import { document, user } from "@/data/core/schema";
import { portalLink, portalNotice } from "@/data/core/portal-schema";
import { application, applicationDocument, legalHold, shareLink, shareLinkViewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

/**
 * Story 6.9 (E06-REQ-18..21, INV-1, INV-7, INV-9): an admin's ZIP holds every
 * role, template and staff user and one folder per candidate equal to that
 * candidate's single export; one system event with counts; a hiring manager
 * is refused and recorded.
 */

const bytesOf = async (stream: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(stream).arrayBuffer());
const exported = async () => (await auditEvents()).filter((e) => e.action === "record.exported");

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const store = memoryFileStore();
  setFileStoreForTests(store);
  const role1 = await openRole(hm, "Organist");
  const role2 = await openRole(hm, "Custodian");
  const a = await addCandidateOk(hm, role1.id, { name: "Alma Alpha", email: "alma@example.org" });
  await addCandidateOk(hm, role2.id, { name: "Alma Alpha", email: "alma@example.org" });
  const b = await addCandidateOk(hm, role2.id, { name: "Bruno Bravo", email: "bruno@example.org" });
  const personOf = async (id: string) => (await getDb().select({ p: application.personId }).from(application).where(eq(application.id, id)))[0].p;
  const alma = await personOf(a);
  const bruno = await personOf(b);
  const lone = uuidv7();
  await ownerDb().execute(sql`INSERT INTO person (id, name) VALUES (${lone}, 'Lone Person')`);

  const db = ownerDb();
  const docId = uuidv7();
  const bytes = new TextEncoder().encode(`%PDF-1.4 alma ${docId}`);
  await store.put(`documents/${docId}`, bytes, { contentType: "application/pdf", size: bytes.byteLength });
  await db.insert(document).values({ id: docId, personId: alma, storageKey: `documents/${docId}`, fileName: "Résumé.pdf", mediaType: "application/pdf", sizeBytes: bytes.byteLength, sha256: "0".repeat(64), uploadedBy: hm.userId });
  await db.insert(applicationDocument).values({ documentId: docId, applicationId: a });

  const linkId = uuidv7();
  const tokenHash = crypto.getRandomValues(new Uint8Array(32));
  await db.insert(shareLink).values({ id: linkId, roleId: role1.id, label: "Committee", tokenHash, createdBy: hm.userId });
  await db.insert(shareLinkViewer).values({ id: uuidv7(), shareLinkId: linkId, name: "Pastor Viewer" });
  const holdId = uuidv7();
  await db.insert(legalHold).values({ id: holdId, roleId: role2.id, reason: "Role dispute", placedBy: hm.userId });
  await db.insert(portalLink).values({ id: uuidv7(), place: "guide", name: "Promotion guide", url: "https://example.org/guide", icon: "book", position: 0, createdBy: admin.userId, updatedBy: admin.userId });
  await db.insert(portalNotice).values({ id: 1, title: "Office closed Monday", updatedBy: admin.userId });
  return { hm, admin, chad, role1, role2, alma, bruno, lone, docId, bytes, linkId, holdId };
}

describe("whole-system export", () => {
  beforeEach(resetDatabase);
  afterEach(() => setFileStoreForTests(null));

  it("E06-REQ-18..20: roles, templates, users and one folder per candidate equal to the single export; one system event", async () => {
    const { admin, role1, role2, alma, bruno, lone, docId, bytes, linkId, holdId } = await setup();
    const now = new Date("2026-12-15T20:00:00Z");
    const result = await exportSystem(admin, now);
    if (!result.ok) throw new Error("export refused");
    expect(result.fileName).toBe("hiring-dashboard-export-2026-12-15.zip");
    const zip = unzipSync(await bytesOf(result.body));
    const names = Object.keys(zip);
    expect(names).toEqual(expect.arrayContaining(["README.txt", "roles.json", "templates.json", "users.json"]));
    expect(strFromU8(zip["README.txt"])).toContain("Ada Admin");

    const roles = JSON.parse(strFromU8(zip["roles.json"]));
    expect(roles.map((r: { id: string }) => r.id).sort()).toEqual([role1.id, role2.id].sort());
    const organist = roles.find((r: { id: string }) => r.id === role1.id);
    expect(organist.setupVersions.length).toBeGreaterThanOrEqual(1);
    expect(organist.createdByName).toBe("Hana Manager");
    expect(organist.shareLinks).toMatchObject([{ id: linkId, label: "Committee", viewers: [{ name: "Pastor Viewer" }] }]);
    expect(organist.shareLinks[0]).not.toHaveProperty("tokenHash");
    expect(roles.find((r: { id: string }) => r.id === role2.id).legalHolds).toMatchObject([{ id: holdId, reason: "Role dispute" }]);

    const portal = JSON.parse(strFromU8(zip["portal.json"]));
    expect(portal.links).toMatchObject([{ name: "Promotion guide", url: "https://example.org/guide", createdByName: "Ada Admin" }]);
    expect(portal.notice).toMatchObject({ title: "Office closed Monday" });

    const templates = JSON.parse(strFromU8(zip["templates.json"]));
    expect(templates.length).toBeGreaterThan(0);
    const users = JSON.parse(strFromU8(zip["users.json"]));
    expect(users.map((u: { email: string }) => u.email).sort()).toEqual(["admin@example.org", "chad@example.org", "hm@example.org"]);
    for (const u of users) expect(Object.keys(u).sort()).toEqual(["active", "appRole", "communicationsAccess", "communicationsLevel", "createdAt", "email", "financeAccess", "id", "name", "onboardingLevel", "receiptsLevel", "updatedAt"]);
    const all = names.map((n) => (n.endsWith(".json") || n.endsWith(".txt") ? strFromU8(zip[n]) : "")).join("\n");
    expect(all).not.toMatch(/tokenHash|"token"|session/i);

    // One folder per candidate, each equal to that candidate's single export.
    const folders = [...new Set(names.filter((n) => n.startsWith("candidates/")).map((n) => n.split("/")[1]))].sort();
    expect(folders).toEqual([alma, bruno, lone].sort());
    expect(zip[`candidates/${alma}/documents/${docId}-Résumé.pdf`]).toEqual(bytes);

    const [event] = await exported();
    expect(await exported()).toHaveLength(1);
    expect(event).toMatchObject({ outcome: "allowed", actorUserId: admin.userId, recordType: "system", recordId: null });
    expect(event.details).toEqual({ scope: "system", roleCount: 2, templateCount: templates.length, userCount: 3, candidateCount: 3, applicationCount: 3, documentCount: 1 });
    expect(nonIdDetails(event.details, new Set(["system"]))).toEqual([]);

    for (const personId of folders) {
      const single = await exportCandidate(admin, personId, now);
      if (!single.ok) throw new Error("single export refused");
      const one = unzipSync(await bytesOf(single.body));
      const inFolder = names.filter((n) => n.startsWith(`candidates/${personId}/`)).map((n) => n.slice(`candidates/${personId}/`.length));
      expect(inFolder.sort()).toEqual(Object.keys(one).sort());
      for (const n of inFolder) expect(zip[`candidates/${personId}/${n}`], n).toEqual(one[n]);
    }
  });

  it("E06-REQ-21: a hiring manager and an interviewer are refused and recorded", async () => {
    const { hm, chad } = await setup();
    expect(await exportSystem(hm)).toMatchObject({ ok: false, status: 403 });
    expect(await exportSystem(chad)).toMatchObject({ ok: false, status: 403 });
    const events = await exported();
    expect(events).toMatchObject([
      { outcome: "refused", actorUserId: hm.userId, recordType: "system", details: { permission: "record.export_all" } },
      { outcome: "refused", actorUserId: chad.userId, recordType: "system" },
    ]);
  });

  it("E06-REQ-18: the download stops when the admin is demoted while it is written", async () => {
    const { admin } = await setup();
    const result = await exportSystem(admin);
    if (!result.ok) throw new Error("export refused");
    await ownerDb().update(user).set({ appRole: "hiring_manager" }).where(eq(user.id, admin.userId));
    await expect(bytesOf(result.body)).rejects.toThrow();
  });
});

describe("GET /records/export/system", () => {
  beforeEach(resetDatabase);
  afterEach(() => setFileStoreForTests(null));

  const get = (headers: Record<string, string>) => GET(new Request(`${TEST_BASE_URL}/records/export/system`, { headers }));

  it("streams the ZIP to an admin with private download headers; 401, cross-site 403 and hiring manager 403", async () => {
    await setup();
    expect((await get({})).status).toBe(401);
    const adminCookie = await signIn("admin@example.org");
    expect((await get({ cookie: adminCookie, "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(await exported()).toHaveLength(0);
    const response = await get({ cookie: adminCookie, "sec-fetch-site": "same-origin" });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="hiring-dashboard-export-\d{4}-\d{2}-\d{2}\.zip"/);
    expect(Object.keys(unzipSync(new Uint8Array(await response.arrayBuffer())))).toContain("roles.json");
    const hmCookie = await signIn("hm@example.org");
    expect((await get({ cookie: hmCookie })).status).toBe(403);
    expect((await exported()).map((e) => e.outcome)).toEqual(["allowed", "refused"]);
  });
});
