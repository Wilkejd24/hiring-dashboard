// Shared setup for the candidate export tests.

import { v7 as uuidv7 } from "uuid";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect } from "vitest";
import { application, keepInMind, legalHold, } from "@/data/hiring/schema";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, ownerDb, resetDatabase } from "./helpers";
import { add, seedApplication, type Tokens } from "./candidate-export-seed";

/**
 * Story 6.8 (E06-REQ-16, 17, 19..21, INV-1, INV-7, INV-9): one candidate's
 * ZIP holds every row of theirs in every applicant table and nothing of
 * anyone else, every document's exact bytes; refusals and the one export
 * event are recorded with ids and counts only.
 */

export async function bodyBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const store = memoryFileStore();
  setFileStoreForTests(store);
  const role1 = await openRole(hm, "Organist");
  const role2 = await openRole(hm, "Youth Pastor");
  const role3 = await openRole(hm, "Custodian");

  const a1 = await addCandidateOk(hm, role1.id, { name: "Alma Alpha", email: "alma@example.org" });
  const a2 = await addCandidateOk(hm, role2.id, { name: "Alma Alpha", email: "alma@example.org" });
  const b1 = await addCandidateOk(hm, role1.id, { name: "Bruno Bravo", email: "bruno@example.org" });
  const b3 = await addCandidateOk(hm, role3.id, { name: "Bruno Bravo", email: "bruno@example.org" });
  const personOf = async (id: string) => (await getDb().select({ p: application.personId }).from(application).where(eq(application.id, id)))[0].p;
  const alma = await personOf(a1);
  const bruno = await personOf(b1);
  expect(await personOf(a2)).toBe(alma);
  expect(await personOf(b3)).toBe(bruno);

  const tokensA: Tokens = new Map();
  const tokensB: Tokens = new Map();
  const files = new Map<string, Uint8Array>();
  const seededA = [
    await seedApplication({ tag: "ALPHA1", hm, applicationId: a1, personId: alma, roleId: role1.id, store, tokens: tokensA, files }),
    await seedApplication({ tag: "ALPHA2", hm, applicationId: a2, personId: alma, roleId: role2.id, store, tokens: tokensA, files }),
  ];
  const seededB = [
    await seedApplication({ tag: "BRAVO1", hm, applicationId: b1, personId: bruno, roleId: role1.id, store, tokens: tokensB, files }),
    await seedApplication({ tag: "BRAVO3", hm, applicationId: b3, personId: bruno, roleId: role3.id, store, tokens: tokensB, files }),
  ];

  // Holds: A's person hold (released), a hold on A's role 2, B's person hold, a hold on B's role 3.
  const db = ownerDb();
  const holdA = uuidv7();
  const holdRole2 = uuidv7();
  const holdB = uuidv7();
  const holdRole3 = uuidv7();
  await db.insert(legalHold).values([
    { id: holdA, personId: alma, reason: "ALPHA hold reason", placedBy: hm.userId, releasedAt: new Date(), releasedBy: admin.userId },
    { id: holdRole2, roleId: role2.id, reason: "Role two dispute", placedBy: hm.userId },
    { id: holdB, personId: bruno, reason: "BRAVO hold reason", placedBy: hm.userId },
    { id: holdRole3, roleId: role3.id, reason: "Role three dispute", placedBy: hm.userId },
  ]);
  add(tokensA, "legal_hold", holdA, holdRole2, "ALPHA hold reason");
  await db.insert(keepInMind).values([
    { personId: alma, note: "ALPHA kept in mind", addedBy: hm.userId },
    { personId: bruno, note: "BRAVO kept in mind", addedBy: hm.userId },
  ]);
  add(tokensA, "keep_in_mind", "ALPHA kept in mind");
  add(tokensB, "keep_in_mind", "BRAVO kept in mind");
  add(tokensB, "legal_hold", holdB, holdRole3, "BRAVO hold reason");

  return { hm, admin, chad, store, alma, bruno, a1, a2, b1, tokensA, tokensB, files, seededA, seededB, role1, role2 };
}

export const exported = async () => (await auditEvents()).filter((e) => e.action === "record.exported");

export function suiteHooks() {
  beforeEach(resetDatabase);

  afterEach(() => setFileStoreForTests(null));
}
