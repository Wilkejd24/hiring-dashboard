// Shared setup for the applicant's own page tests.

import { APPLY_CONTACT, splitName } from "./apply-contact";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, vi, type MockInstance } from "vitest";
import { POST as applyRoute } from "@/app/(apply)/jobs/[roleId]/apply/send/route";
import { POST as linkAgainRoute } from "@/app/(apply)/my/link-again/route";
import { GET as openRoute } from "@/app/(apply)/my/open/[token]/route";
import { LINK_AGAIN_CONFIRMATION, linkAgainRefusals, requestLinkAgain } from "@/data/access/applicant";
import { INTAKE_CONFIRMATION } from "@/data/access/public";
import { updateRolePublic } from "@/data/access/roles";
import { message } from "@/data/comms/schema";
import { linkStates } from "@/data/hiring/applicant-links";
import { application } from "@/data/hiring/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { setHumanCheckForTests } from "@/data/platform/captcha";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { actorFor, addUser, auditEvents, clearEmails, openRole, readEmails, resetDatabase } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

export const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");

export const SAM = { name: "Samantha Quillfeather", email: "sam.quillfeather@example.org" };

export const RESUME_NAME = "Quillfeather resume.pdf";

export const STAFF_DOC = "Interview notes.pdf";

export const RESULT_NAME = "DISC report.pdf";

export const DAY = 24 * 60 * 60 * 1000;

export const LINK = /https?:\/\/\S+\/my\/open\/([A-Za-z0-9_-]{43})/;

export const ENUMS = new Set<string>([...linkStates, ...linkAgainRefusals, "public", "system", "applicant", "link_again", "acknowledgment", "applicant_link", "sending", "sent"]);

export async function apply(roleId: string, fields: Record<string, string> = {}, ip = "203.0.113.7") {
  const form = new FormData();
  for (const [k, v] of Object.entries({ ...APPLY_CONTACT, ...splitName(SAM.name), email: SAM.email, ...fields })) form.set(k, v);
  form.set("resume", new File([PDF as Uint8Array<ArrayBuffer>], RESUME_NAME));
  const encoded = new Request("http://x/", { method: "POST", body: form });
  const body = new Uint8Array(await encoded.arrayBuffer());
  const response = await applyRoute(
    new Request(`${TEST_BASE_URL}/jobs/${roleId}/apply/send`, {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: TEST_BASE_URL,
        "content-type": encoded.headers.get("content-type")!,
        "content-length": String(body.byteLength),
        "cf-connecting-ip": ip,
      },
      body,
    }),
    { params: Promise.resolve({ roleId }) },
  );
  return { status: response.status, body: await response.json() };
}

export async function linkAgainPost(body: unknown, headers: Record<string, string> = {}) {
  const text = JSON.stringify(body);
  if (headers["content-length"] === "") {
    // A request with no declared length.
    const response = await linkAgainRoute(
      new Request(`${TEST_BASE_URL}/my/link-again`, { method: "POST", headers: { host: "localhost:3000", origin: TEST_BASE_URL, "content-type": "application/json" }, body: text }),
    );
    return { status: response.status, body: await response.json(), cacheControl: response.headers.get("cache-control") };
  }
  const response = await linkAgainRoute(
    new Request(`${TEST_BASE_URL}/my/link-again`, {
      method: "POST",
      headers: { host: "localhost:3000", origin: TEST_BASE_URL, "content-type": "application/json", "content-length": String(text.length), "cf-connecting-ip": "203.0.113.7", ...headers },
      body: text,
    }),
  );
  return { status: response.status, body: await response.json(), cacheControl: response.headers.get("cache-control") };
}

export async function open(token: string, ip = "203.0.113.7") {
  const response = await openRoute(new Request(`${TEST_BASE_URL}/my/open/${token}`, { headers: { "cf-connecting-ip": ip } }), {
    params: Promise.resolve({ token }),
  });
  return { status: response.status, location: response.headers.get("location"), cookie: response.headers.get("set-cookie"), cacheControl: response.headers.get("cache-control") };
}

export let tasks: AfterResponseTask[];

export let logs: MockInstance[];

export const issuedTokens: string[] = [];

export async function runTasks() {
  const pending = tasks.splice(0);
  for (const t of pending) await t();
}

/** Every personal link emailed to `to` so far, newest last. */
export async function tokensTo(to: string): Promise<string[]> {
  const tokens = (await readEmails()).filter((e) => e.to === to).map((e) => e.text.match(LINK)?.[1]).filter((t): t is string => Boolean(t));
  for (const t of tokens) if (!issuedTokens.includes(t)) issuedTokens.push(t);
  return tokens;
}

export async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const role = await openRole(hm, "Youth Pastor");
  expect((await updateRolePublic(hm, role.id, { publicDescription: "Lead our youth.", takesApplications: true })).ok).toBe(true);
  expect(await apply(role.id)).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
  const [app] = await getDb().select().from(application).where(eq(application.roleId, role.id));
  // Story 4.5: the application's acknowledgment (with its own link) is sent; these tests start after it.
  await runTasks();
  expect(await tokensTo(SAM.email)).toHaveLength(1);
  await clearEmails();
  return { hm, role, applicationId: app.id };
}

export async function freshToken(email = SAM.email): Promise<string> {
  expect(await requestLinkAgain({ email, honeypot: "", ip: "203.0.113.7" })).toEqual({ status: 200, body: { ok: true, message: LINK_AGAIN_CONFIRMATION } });
  await runTasks();
  return (await tokensTo(email)).at(-1)!;
}

export async function decide(applicationId: string, daysAgo: number) {
  await getDb()
    .update(application)
    .set({ outcome: "declined", outcomeReason: "Not this time", decidedAt: new Date(Date.now() - daysAgo * DAY) })
    .where(eq(application.id, applicationId));
}

export function suiteHooks() {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    setFileStoreForTests(memoryFileStore());
    setHumanCheckForTests(async () => "skipped");
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
    logs = (["error", "warn", "log", "info"] as const).map((m) => vi.spyOn(console, m));
    issuedTokens.length = 0;
  });

  afterEach(async () => {
    // E04-REQ-40: no token, email or name in logs, audit rows or stored messages.
    const printed = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    const audit = JSON.stringify(await auditEvents());
    const messages = JSON.stringify(await getDb().select().from(message));
    for (const secret of issuedTokens) {
      expect(printed).not.toContain(secret);
      expect(audit).not.toContain(secret);
      expect(messages).not.toContain(secret);
    }
    for (const secret of [SAM.email, SAM.name, "203.0.113.7"]) {
      expect(printed).not.toContain(secret);
      expect(audit).not.toContain(secret);
    }
    for (const l of logs) l.mockRestore();
    vi.unstubAllEnvs();
    setFileStoreForTests(null);
    setHumanCheckForTests(null);
    setAfterResponseForTests(null);
  });
}
