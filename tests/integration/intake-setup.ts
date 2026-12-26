// Shared setup for the public application form tests.

import { APPLY_CONTACT, splitName } from "./apply-contact";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, vi, type MockInstance } from "vitest";
import { POST as applyRoute } from "@/app/(apply)/jobs/[roleId]/apply/send/route";
import { INTAKE_CONFIRMATION } from "@/data/access/public";
import { intakeRefusals } from "@/data/access/public-intake-record";
import { updateRolePublic } from "@/data/access/roles";
import { documentMediaTypes } from "@/data/core/document-types";
import { document, person } from "@/data/core/schema";
import { elapsedBuckets } from "@/data/hiring/intake";
import { application, intakeAttempt } from "@/data/hiring/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { setHumanCheckForTests, type HumanCheck } from "@/data/platform/captcha";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { actorFor, addUser, openRole, resetDatabase } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

export const enc = (text: string) => new TextEncoder().encode(text);

export const PDF = enc("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");

export const DOCX = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...enc("word/document.xml")]);

export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

export const SAM = { name: "Samantha Quillfeather", email: "sam.quillfeather@example.org", phone: APPLY_CONTACT.phone };

export const RESUME_NAME = "Quillfeather resume.pdf";

export const ENUMS = new Set<string>([...documentMediaTypes, ...intakeRefusals, ...elapsedBuckets, "public", "system", "applied", "added", "draft", "open", "on_hold", "publicDescription", "takesApplications", "acknowledgment", "sending"]);

export type Part = { name: string; bytes: Uint8Array };

export async function post(
  roleId: string,
  parts: { fields?: Record<string, string>; resume?: Part | null; coverLetter?: Part | null },
  headers: Record<string, string> = {},
) {
  const form = new FormData();
  const fields = { ...APPLY_CONTACT, ...splitName(SAM.name), email: SAM.email, phone: SAM.phone, startedAt: String(Date.now() - 7 * 60_000), ...parts.fields };
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  const resume = parts.resume === undefined ? { name: RESUME_NAME, bytes: PDF } : parts.resume;
  if (resume) form.set("resume", new File([resume.bytes as Uint8Array<ArrayBuffer>], resume.name));
  if (parts.coverLetter) form.set("coverLetter", new File([parts.coverLetter.bytes as Uint8Array<ArrayBuffer>], parts.coverLetter.name));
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
        "cf-connecting-ip": "203.0.113.7",
        ...headers,
      },
      body,
    }),
    { params: Promise.resolve({ roleId }) },
  );
  return { status: response.status, body: (await response.json()) as { ok: boolean; message?: string; error?: { code: string; message: string; fields?: Record<string, string> } } };
}

export const OK_BODY = { ok: true, message: INTAKE_CONFIRMATION };

export async function counts() {
  const db = getDb();
  const [p] = await db.select({ n: sql<number>`count(*)::int` }).from(person);
  const [a] = await db.select({ n: sql<number>`count(*)::int` }).from(application);
  const [d] = await db.select({ n: sql<number>`count(*)::int` }).from(document);
  return { people: p.n, applications: a.n, documents: d.n };
}

export let store: ReturnType<typeof memoryFileStore>;

export let human: HumanCheck;
/** What the human check answers, for a test that needs another answer. */
export function setHuman(check: HumanCheck) {
  human = check;
}

export let tasks: AfterResponseTask[];

export let logs: MockInstance[];

export async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const interviewer = actorFor(await addUser({ email: "ian@example.org", name: "Ian Interviewer", appRole: "interviewer" }));
  const listed = await openRole(hm, "Youth Pastor");
  const set = await updateRolePublic(hm, listed.id, { publicDescription: "Lead our youth.\nFull time.", takesApplications: true });
  expect(set.ok).toBe(true);
  return { hm, interviewer, listed };
}

/** Attempt rows counted toward the limits (kind `apply`). */
export const applyAttempts = async () => (await getDb().select().from(intakeAttempt)).filter((a) => a.kind === "apply").length;

export function suiteHooks() {
  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
    human = "skipped";
    setHumanCheckForTests(async () => human);
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
    logs = (["error", "warn", "log", "info"] as const).map((m) => vi.spyOn(console, m));
  });

  afterEach(() => {
    // E04-REQ-40: nothing any test here logged carries a name, email, phone or file name.
    const printed = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    for (const secret of [SAM.name, "Quillfeather", SAM.email, SAM.phone, RESUME_NAME, "203.0.113.7"]) expect(printed).not.toContain(secret);
    for (const l of logs) l.mockRestore();
    setFileStoreForTests(null);
    setHumanCheckForTests(null);
    setAfterResponseForTests(null);
  });
}
