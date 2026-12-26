import { beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE_FAILED_MESSAGE, uploadDocument } from "@/data/access/documents";
import { document } from "@/data/core/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, openRole, resetDatabase } from "./helpers";

// On Workers without the DOCUMENTS binding, getFileStore() throws (data/platform/files.ts).
vi.mock("@/data/platform/files", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/platform/files")>()),
  getFileStore: () => {
    throw new Error("The DOCUMENTS file storage binding is missing.");
  },
}));

describe("documents: missing DOCUMENTS binding", () => {
  beforeEach(resetDatabase);

  it("E02-REQ-59: is a storage failure (UX-43), and saves no record", async () => {
    const hm = actorFor(await addUser({ email: "hm@example.org", appRole: "hiring_manager" }));
    const role = await openRole(hm);
    const applicationId = await addCandidateOk(hm, role.id, { name: "Sam Rivera" });
    expect(await uploadDocument(hm, applicationId, { name: "Resume.pdf", bytes: new TextEncoder().encode("%PDF-1.4\n") })).toEqual({
      ok: false,
      error: { code: "storage_failed", message: STORAGE_FAILED_MESSAGE },
    });
    expect(await getDb().select().from(document)).toHaveLength(0);
  });
});
