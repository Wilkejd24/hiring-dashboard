// Requests and storage failures that save nothing.

import { describe, expect, it } from "vitest";
import { POST as applyRoute, GET as applyRouteGet } from "@/app/(apply)/jobs/[roleId]/apply/send/route";
import { updateRolePublic } from "@/data/access/roles";
import { application } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { auditEvents, openRole } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { enc, DOCX, post, OK_BODY, counts, store, logs, setup, suiteHooks } from "./intake-setup";

describe("story 4.1: apply for an open role", () => {
  suiteHooks();

  it("CSRF and size: a cross-site POST is 403, an oversize one 413, a GET 404; nothing saved", async () => {
    const { listed } = await setup();
    expect((await post(listed.id, {}, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post(listed.id, {}, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    const oversize = await applyRoute(
      new Request(`${TEST_BASE_URL}/jobs/${listed.id}/apply/send`, {
        method: "POST",
        headers: { host: "localhost:3000", origin: TEST_BASE_URL, "content-length": String(31 * 1024 * 1024), "content-type": "multipart/form-data; boundary=x" },
        body: "x",
      }),
      { params: Promise.resolve({ roleId: listed.id }) },
    );
    expect(oversize.status).toBe(413);
    expect((await applyRouteGet()).status).toBe(404);
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
  });

  it("a role closed between page load and submit refuses inside the transaction and deletes the stored files", async () => {
    const { hm, listed } = await setup();
    // Turn the role offline while the request is between the pre-check and the save: storage put runs in between.
    const put = store.put.bind(store);
    store.put = async (...args) => {
      await updateRolePublic(hm, listed.id, { publicDescription: "Lead our youth.", takesApplications: false });
      return put(...args);
    };
    const answer = await post(listed.id, {});
    expect(answer.status).toBe(404);
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
    expect((await auditEvents()).filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual(["not_listed"]);
  });

  it("a storage failure on the second file answers 503 and keeps nothing", async () => {
    const { listed } = await setup();
    const put = store.put.bind(store);
    let puts = 0;
    store.put = async (...args) => {
      puts += 1;
      if (puts === 2) throw new Error("storage down");
      return put(...args);
    };
    const answer = await post(listed.id, { coverLetter: { name: "Cover.docx", bytes: DOCX } });
    expect(answer.status).toBe(503);
    expect(answer.body.error?.code).toBe("storage_failed");
    expect(store.keys()).toEqual([]);
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
  });

  it("two first submissions with one new email at once: one person, one application, the loser's files deleted", async () => {
    const { listed } = await setup();
    const [a, b] = await Promise.all([
      post(listed.id, {}, { "cf-connecting-ip": "198.51.100.21" }),
      post(listed.id, {}, { "cf-connecting-ip": "198.51.100.22" }),
    ]);
    expect(a).toEqual({ status: 200, body: OK_BODY });
    expect(b).toEqual({ status: 200, body: OK_BODY });
    expect(await counts()).toEqual({ people: 1, applications: 1, documents: 1 });
    expect(store.keys()).toHaveLength(1);
    expect((await auditEvents()).filter((e) => e.action === "application.apply_repeated")).toHaveLength(1);
  });

  it("two first submissions with one new email to two listed roles at once: one person, one application in each role", async () => {
    const { hm, listed } = await setup();
    const other = await openRole(hm, "Organist");
    expect((await updateRolePublic(hm, other.id, { publicDescription: "Play.", takesApplications: true })).ok).toBe(true);
    const [a, b] = await Promise.all([
      post(listed.id, {}, { "cf-connecting-ip": "198.51.100.31" }),
      post(other.id, {}, { "cf-connecting-ip": "198.51.100.32" }),
    ]);
    expect(a).toEqual({ status: 200, body: OK_BODY });
    expect(b).toEqual({ status: 200, body: OK_BODY });
    expect(await counts()).toEqual({ people: 1, applications: 2, documents: 2 });
    const apps = await getDb().select().from(application);
    expect(new Set(apps.map((x) => x.roleId))).toEqual(new Set([listed.id, other.id]));
    expect(store.keys()).toHaveLength(2);
  });

  it("a missing or non-numeric content-length is 411; nothing saved", async () => {
    const { listed } = await setup();
    for (const length of [null, "abc", "12x"]) {
      const headers: Record<string, string> = { host: "localhost:3000", origin: TEST_BASE_URL, "content-type": "multipart/form-data; boundary=x" };
      if (length !== null) headers["content-length"] = length;
      const response = await applyRoute(
        new Request(`${TEST_BASE_URL}/jobs/${listed.id}/apply/send`, {
          method: "POST",
          headers,
          body: new ReadableStream({ start: (c) => (c.enqueue(enc("x")), c.close()) }),
          duplex: "half",
        } as RequestInit),
        { params: Promise.resolve({ roleId: listed.id }) },
      );
      expect(response.status, String(length)).toBe(411);
    }
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
  });

  it("a valid resume with a bad email records one invalid_input refusal naming the field", async () => {
    const { listed } = await setup();
    const answer = await post(listed.id, { fields: { email: "not-an-email" } });
    expect(answer.status).toBe(400);
    expect(answer.body.error?.fields).toEqual({ email: "Enter a valid email address" });
    const refused = (await auditEvents()).filter((e) => e.action === "intake.refused");
    expect(refused).toHaveLength(1);
    expect(refused[0].details).toMatchObject({ reason: "invalid_input", fields: ["email"] });
  });

  it("an intake storage failure logs intake.store_failed, and intake.orphan_delete_failed when the cleanup fails (error kind only)", async () => {
    const { listed } = await setup();
    let puts = 0;
    const put = store.put.bind(store);
    store.put = async (...args) => {
      puts += 1;
      if (puts === 2) throw new Error("storage down");
      return put(...args);
    };
    store.delete = async () => {
      throw new Error("delete down");
    };
    const answer = await post(listed.id, { coverLetter: { name: "Cover.docx", bytes: DOCX } });
    expect(answer.status).toBe(503);
    const calls = logs.flatMap((l) => l.mock.calls);
    expect(calls).toContainEqual(["intake.store_failed", { error: "Error" }]);
    expect(calls).toContainEqual(["intake.orphan_delete_failed", { error: "Error" }]);
    expect(calls.map((c) => c[0]).filter((e) => typeof e === "string" && e.startsWith("candidate_step."))).toEqual([]);
  });
});
