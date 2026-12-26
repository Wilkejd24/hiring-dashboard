// Shared setup for the share link review tests.

import { afterEach, beforeEach, vi } from "vitest";
import { type LinkActor } from "@/data/access";
import { nameViewer, openShareLink } from "@/data/access/review";
import { createShareLink } from "@/data/access/share-links";
import { intakeAttempt } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

/** Story 3.3, link holders (E03-REQ-20..36, AD-24..AD-28, T4, T9, T10): `/r/open`, the name step, review reads, file links, throttle. */

export const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");

export async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org", phone: "(616) 555-0100" });
  const kim = await addCandidateOk(hm, role.id, { name: "Kim Lee", email: "kim@example.org" });
  const lou = await addCandidateOk(hm, role.id, { name: "Lou Park", email: "lou@example.org" });
  const created = await createShareLink(hm, role.id, { label: "Personnel committee", applicationIds: [sam, kim] });
  if (!created.ok) throw new Error("create failed");
  return { hm, role, sam, kim, lou, linkId: created.data.id, token: created.data.token };
}

export function openRequest(body: unknown, headers: Record<string, string> = {}) {
  return new Request(`${TEST_BASE_URL}/r/open`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: TEST_BASE_URL, "sec-fetch-site": "same-origin", ...headers },
    body: JSON.stringify(body),
  });
}

export async function named(token: string, name = "Ruth Elder"): Promise<LinkActor> {
  const opened = await openShareLink(token, null);
  if (opened.kind !== "open") throw new Error("not open");
  const result = await nameViewer({ kind: "pending", linkId: opened.linkId }, name);
  if (!result.ok) throw new Error(result.message);
  return { kind: "link", shareLinkId: opened.linkId, viewerId: result.viewerId };
}

export const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);

export const misses = () => getDb().select().from(intakeAttempt);

export let store: ReturnType<typeof memoryFileStore>;

export function suiteHooks() {
  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
  });

  afterEach(() => {
    setFileStoreForTests(null);
    vi.restoreAllMocks();
  });
}
