// The upload route.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as uploadRoute } from "@/app/applications/[applicationId]/documents/route";
import { listDocuments, STORAGE_FAILED_MESSAGE } from "@/data/access/documents";
import { document } from "@/data/core/schema";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { auditEvents, resetDatabase, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { enc, RESUME, COVER, EXE_AS_PDF, samProfile, store, setStore } from "./documents-setup";

describe("upload route (POST /applications/<id>/documents)", () => {
  beforeEach(async () => {
    await resetDatabase();
    setStore(memoryFileStore());
    setFileStoreForTests(store);
  });
  afterEach(() => setFileStoreForTests(null));

  /** Posts as a browser does: a multipart body with its Content-Length. */
  const post = async (applicationId: string, headers: Record<string, string>, files: { name: string; bytes: Uint8Array }[]) => {
    const form = new FormData();
    for (const f of files) form.append("file", new File([f.bytes as Uint8Array<ArrayBuffer>], f.name));
    const encoded = new Response(form);
    const body = await encoded.arrayBuffer();
    return uploadRoute(
      new Request(`${TEST_BASE_URL}/applications/${applicationId}/documents`, {
        method: "POST",
        headers: { host: "localhost:3000", "content-type": encoded.headers.get("content-type")!, "content-length": String(body.byteLength), ...headers },
        body,
      }),
      { params: Promise.resolve({ applicationId }) },
    );
  };

  it("same-origin, signed in, one file: stores it and answers the JSON result", async () => {
    const { hm, applicationId } = await samProfile();
    const cookie = await signIn("hm@example.org");

    const crossSite = await post(applicationId, { cookie, origin: "https://evil.example" }, [RESUME]);
    expect(crossSite.status).toBe(403);
    const noSession = await post(applicationId, { origin: TEST_BASE_URL }, [RESUME]);
    expect(noSession.status).toBe(401);
    const chunked = await uploadRoute(
      new Request(`${TEST_BASE_URL}/applications/${applicationId}/documents`, {
        method: "POST",
        headers: { host: "localhost:3000", cookie, origin: TEST_BASE_URL },
        body: new ReadableStream({ start: (c) => (c.enqueue(new Uint8Array(8)), c.close()) }),
        duplex: "half",
      } as RequestInit),
      { params: Promise.resolve({ applicationId }) },
    );
    expect(chunked.status).toBe(411);
    const two = await post(applicationId, { cookie, origin: TEST_BASE_URL }, [RESUME, COVER]);
    expect(two.status).toBe(400);
    expect(await getDb().select().from(document)).toHaveLength(0);

    const response = await post(applicationId, { cookie, origin: TEST_BASE_URL }, [RESUME]);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, data: { applicationId, fileName: "Resume.pdf", mediaType: "application/pdf" } });
    expect((await listDocuments(hm, applicationId)).map((d) => d.fileName)).toEqual(["Resume.pdf"]);

    const refused = await post(applicationId, { cookie, origin: TEST_BASE_URL }, [EXE_AS_PDF]);
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ ok: false, error: { code: "file_refused", message: "The file isn't really a PDF." } });
  });

  it("an interviewer's upload through the route is refused (403) and recorded", async () => {
    const { interviewer, applicationId } = await samProfile();
    const cookie = await signIn("chad@example.org");
    const response = await post(applicationId, { cookie, origin: TEST_BASE_URL }, [RESUME]);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ ok: false, error: { code: "forbidden", message: "Only the hiring manager can do that." } });
    const refusals = (await auditEvents()).filter((e) => e.outcome === "refused" && e.action === "document.uploaded");
    expect(refusals).toMatchObject([{ actorUserId: interviewer.userId, recordId: applicationId }]);
    expect(store.keys()).toHaveLength(0);
  });

  it("E02-REQ-43, F-R4: an interviewer's oversize, length-less or malformed upload is refused (403) before the body is read, one refusal each", async () => {
    const { interviewer, applicationId } = await samProfile();
    const chad = await signIn("chad@example.org");
    const hmCookie = await signIn("hm@example.org");
    const send = (cookie: string, headers: Record<string, string>, body: BodyInit) =>
      uploadRoute(
        new Request(`${TEST_BASE_URL}/applications/${applicationId}/documents`, {
          method: "POST",
          headers: { host: "localhost:3000", cookie, origin: TEST_BASE_URL, ...headers },
          body,
          duplex: "half",
        } as RequestInit),
        { params: Promise.resolve({ applicationId }) },
      );
    const refusals = async () => (await auditEvents()).filter((e) => e.outcome === "refused");
    const oversize = { "content-length": String(30 * 1024 * 1024), "content-type": "multipart/form-data; boundary=x" };
    const stream = () => new ReadableStream({ start: (c) => (c.enqueue(new Uint8Array(8)), c.close()) });
    const garbage = enc("not a multipart body");
    const badForm = { "content-length": String(garbage.byteLength), "content-type": "multipart/form-data; boundary=x" };

    const cases: [string, Record<string, string>, () => BodyInit][] = [
      ["oversize", oversize, () => "x"],
      ["no length", {}, stream],
      ["bad form", badForm, () => garbage],
    ];
    for (const [what, headers, body] of cases) {
      const before = (await refusals()).length;
      const response = await send(chad, headers, body());
      expect(response.status, what).toBe(403);
      expect(await response.json(), what).toEqual({ ok: false, error: { code: "forbidden", message: "Only the hiring manager can do that." } });
      const added = (await refusals()).slice(before);
      expect(added, what).toMatchObject([{ action: "document.uploaded", actorUserId: interviewer.userId, recordType: "application", recordId: applicationId }]);
    }

    // INV-9: the hiring manager's transport problems answer as before and record nothing.
    const before = (await auditEvents()).length;
    expect((await send(hmCookie, oversize, "x")).status).toBe(413);
    expect((await send(hmCookie, {}, stream())).status).toBe(411);
    expect((await send(hmCookie, badForm, garbage)).status).toBe(400);
    expect(await auditEvents()).toHaveLength(before);
    expect(store.keys()).toHaveLength(0);
  });

  it("storage refusing answers 503 with the storage message", async () => {
    const { applicationId } = await samProfile();
    const cookie = await signIn("hm@example.org");
    setFileStoreForTests({ put: async () => Promise.reject(new Error("down")), get: async () => null, delete: async () => {} });
    const response = await post(applicationId, { cookie, origin: TEST_BASE_URL }, [RESUME]);
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "storage_failed", message: STORAGE_FAILED_MESSAGE } });
  });
});
