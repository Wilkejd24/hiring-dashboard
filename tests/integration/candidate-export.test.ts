// What the export includes, who may take it and its download route.

import { sql } from "drizzle-orm";
import { unzipSync, strFromU8 } from "fflate";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/(staff)/records/export/candidates/[personId]/route";
import { exportCandidate } from "@/data/access/exports";
import { CANDIDATE_EXPORT_TABLE_NAMES } from "@/data/records/candidate-export";
import { setFileStoreForTests } from "@/data/platform/files";
import { actorFor, ownerDb, resetDatabase, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { bodyBytes, setup, exported, suiteHooks } from "./candidate-export-setup";

describe("candidate export", () => {
  suiteHooks();

  it("E06-REQ-17 guard: every table reaching application or person is exported", async () => {
    const { rows } = await ownerDb().execute<{ t: string }>(sql`
      WITH RECURSIVE fk AS (
        SELECT c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent
        FROM pg_constraint c
        WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
      ), reach(t) AS (
        SELECT 'application'::text UNION SELECT 'person'::text
        UNION SELECT fk.child FROM fk JOIN reach ON fk.parent = reach.t
      )
      SELECT t FROM reach ORDER BY t`);
    const reached = rows.map((r) => r.t.replace(/^"|"$/g, ""));
    // Sanity: the query sees the known tables.
    expect(reached).toEqual(expect.arrayContaining(["application", "person", "step_submission", "document_text", "legal_hold"]));
    const missing = reached.filter((t) => !CANDIDATE_EXPORT_TABLE_NAMES.includes(t));
    expect(missing, `tables holding candidate data that the export leaves out: ${missing.join(", ")}`).toEqual([]);
  });

  it("E06-REQ-19: a missing stored file is flagged and the ZIP still completes", async () => {
    const { admin, alma, store, seededA } = await setup();
    await store.delete(`documents/${seededA[0].docIds[0]}`);
    const result = await exportCandidate(admin, alma);
    if (!result.ok) throw new Error("export failed");
    const zip = unzipSync(await bodyBytes(result.body));
    const record = JSON.parse(strFromU8(zip["record.json"]));
    const missing = record.documents.find((d: { id: string }) => d.id === seededA[0].docIds[0]);
    expect(missing).toMatchObject({ fileMissing: true, file: null });
    expect(Object.keys(zip).filter((n) => n.startsWith("documents/"))).toHaveLength(3);
  });

  it("leaves the new hire's own details out for someone who doesn't manage onboarding, and says so (story 19.22)", async () => {
    const { hm, alma, tokensA } = await setup();
    const read = async () => {
      const result = await exportCandidate(actorFor({ id: hm.userId, name: hm.name, email: hm.email, appRole: "hiring_manager", onboardingLevel: level }), alma);
      if (!result.ok) throw new Error(result.message);
      return strFromU8(unzipSync(await bodyBytes(result.body))["record.json"]);
    };
    let level: "off" | "view" | "manage" = "manage";
    expect(await read()).toContain(`${tokensA.get("onboarding_task")![1]}`);
    for (level of ["off", "view"] as const) {
      await ownerDb().execute(sql`UPDATE "user" SET onboarding_level = ${level} WHERE id = ${hm.userId}`);
      const raw = await read();
      for (const table of ["onboarding", "onboarding_task", "onboarding_answer", "new_hire_details"]) for (const token of tokensA.get(table) ?? []) expect(raw, table).not.toContain(token);
      expect(raw).toContain("onboardingNote");
    }
  });

  it("E06-REQ-21: an interviewer is refused and the refusal recorded; nothing read", async () => {
    const { chad, alma } = await setup();
    expect(await exportCandidate(chad, alma)).toMatchObject({ ok: false, status: 403 });
    const events = await exported();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ outcome: "refused", actorUserId: chad.userId, recordId: alma, details: { permission: "record.manage" } });
  });

  it("E06-REQ-16: an unknown or malformed id is not found, with no event", async () => {
    const { hm } = await setup();
    expect(await exportCandidate(hm, uuidv7())).toMatchObject({ ok: false, status: 404 });
    expect(await exportCandidate(hm, "not-an-id")).toMatchObject({ ok: false, status: 404 });
    expect(await exported()).toHaveLength(0);
  });

  it("a person with no application and no document exports an empty record", async () => {
    const { hm, alma } = await setup();
    const lone = uuidv7();
    await ownerDb().execute(sql`INSERT INTO person (id, name) VALUES (${lone}, 'Lone Person')`);
    const result = await exportCandidate(hm, lone);
    if (!result.ok) throw new Error("export failed");
    const record = JSON.parse(strFromU8(unzipSync(await bodyBytes(result.body))["record.json"]));
    expect(record).toMatchObject({ person: { id: lone }, applications: [], documents: [], legalHolds: [] });
    expect(JSON.stringify(record)).not.toContain(alma);
  });
});

describe("GET /records/export/candidates/<personId>", () => {
  beforeEach(resetDatabase);
  afterEach(() => setFileStoreForTests(null));

  const get = (personId: string, headers: Record<string, string>) =>
    GET(new Request(`${TEST_BASE_URL}/records/export/candidates/${personId}`, { headers }), { params: Promise.resolve({ personId }) });

  it("streams the ZIP with private download headers to a hiring manager", async () => {
    const { alma } = await setup();
    const cookie = await signIn("hm@example.org");
    const response = await get(alma, { cookie, "sec-fetch-site": "same-origin" });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="candidate-[0-9a-f]{8}-\d{4}-\d{2}-\d{2}\.zip"/);
    const zip = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(Object.keys(zip)).toContain("record.json");
  });

  it("answers 401 without a session, 403 cross-site (nothing recorded), 403 for an interviewer (recorded), 404 for an unknown person", async () => {
    const { alma } = await setup();
    expect((await get(alma, {})).status).toBe(401);
    const hmCookie = await signIn("hm@example.org");
    const cross = await get(alma, { cookie: hmCookie, "sec-fetch-site": "cross-site" });
    expect(cross.status).toBe(403);
    expect(cross.headers.get("cache-control")).toContain("no-store");
    expect(await exported()).toHaveLength(0);
    expect((await get(uuidv7(), { cookie: hmCookie })).status).toBe(404);
    const chadCookie = await signIn("chad@example.org");
    expect((await get(alma, { cookie: chadCookie })).status).toBe(403);
    expect(await exported()).toMatchObject([{ outcome: "refused", recordId: alma }]);
  });
});
