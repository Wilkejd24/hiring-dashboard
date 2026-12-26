// Shared setup for the AI draft tests.

import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { document, documentText } from "@/data/core/schema";
import { application, applicationDocument, applicationHistory, candidateWriteup } from "@/data/hiring/schema";
import { type AiDraftService, type DraftInput, type WriteupDraftTexts } from "@/data/platform/ai-writeup-draft";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, ownerDb } from "./helpers";

/** Story 3.2 (E03-REQ-08..14, 51..55, AD-32): Draft with AI, every row of the plan's matrix. The real API is never called. */

export const DRAFT: WriteupDraftTexts = {
  summary: "Draft summary: Sam led youth ministry for six years.",
  strengths: "Draft strengths: warm with students.",
  concerns: "Draft concerns: little budget experience.",
  questions: "Draft questions: how would Sam run camp?",
};

/** A fake adapter that records each input. */
export function recordingService(answer: () => Promise<WriteupDraftTexts> = async () => ({ ...DRAFT })) {
  const calls: DraftInput[] = [];
  const service: AiDraftService = {
    async draftWriteup(input) {
      calls.push(input);
      return answer();
    },
  };
  return { service, calls };
}

export async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam.secret@example.org", phone: "(616) 555-0199" });
  return { hm, chad, admin, role, sam };
}

export let docClock = Date.parse("2026-01-01T00:00:00Z");

/** Inserts a document with a text row directly (as the owner): extraction itself is story 2.5's. */
export async function addDoc(applicationId: string, opts: { fileName: string; text: string; status?: "pending" | "searchable" | "not_searchable"; removed?: boolean }) {
  const [app] = await ownerDb().select({ personId: application.personId }).from(application).where(eq(application.id, applicationId));
  const id = uuidv7();
  docClock += 60_000;
  const uploadedAt = new Date(docClock);
  await ownerDb()
    .insert(document)
    .values({
      id,
      personId: app.personId,
      storageKey: `documents/${id}`,
      fileName: opts.fileName,
      mediaType: "text/plain",
      sizeBytes: Math.max(1, opts.text.length),
      sha256: createHash("sha256").update(opts.text).digest("hex"),
      uploadedAt,
      removedAt: opts.removed ? new Date(docClock + 1000) : null,
    });
  await ownerDb().insert(applicationDocument).values({ documentId: id, applicationId });
  const status = opts.status ?? "searchable";
  await ownerDb()
    .insert(documentText)
    .values({ documentId: id, status, body: status === "pending" ? null : opts.text, method: status === "pending" ? null : "text" });
  return id;
}

export const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);

export const writeupRows = () => getDb().select().from(candidateWriteup);

export const historyKinds = async (applicationId: string) =>
  (await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, applicationId))).map((h) => h.kind);
