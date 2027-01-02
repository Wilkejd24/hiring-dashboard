// A hired person's review link page stops at the decision.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { uploadDocument, listDocuments } from "@/data/access/documents";
import { recordHire } from "@/data/access/moves";
import { uploadTaskFile } from "@/data/access/new-hire-tasks";
import { addOnboardingTask, startOnboarding } from "@/data/access/onboarding";
import { issueLinkTx } from "@/data/hiring/applicant-links";
import { application } from "@/data/hiring/schema";
import { linkStateTx, reviewCandidateTx, reviewDocumentTx } from "@/data/hiring/share-link-review";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { addDays } from "@/data/hiring/start-date";
import { getDb } from "@/data/platform/db";
import { HIRE_START } from "./onboarding-helpers";
import { PDF, setup, suiteHooks } from "./review-setup";

/** What the link lists for the application, and which of all its files open by id. */
async function onLink(hm: Parameters<typeof listDocuments>[0], linkId: string, applicationId: string) {
  const all = await listDocuments(hm, applicationId);
  return getDb().transaction(async (tx) => {
    const page = await reviewCandidateTx(tx, (await linkStateTx(tx, linkId))!, applicationId);
    const opens: string[] = [];
    for (const d of all) if (await reviewDocumentTx(tx, linkId, d.id)) opens.push(d.fileName);
    return { listed: page!.documents.map((d) => d.fileName).sort(), opens: opens.sort(), all };
  });
}

describe("files on a review link after a hire", () => {
  suiteHooks();

  it("keeps what came before the decision; hides later files, replacements and new-hire uploads, also once reopened", async () => {
    const { hm, sam, kim, linkId } = await setup();
    const upload = async (applicationId: string, name: string, replaces?: string) =>
      expect((await uploadDocument(hm, applicationId, { name, bytes: PDF }, replaces)).ok).toBe(true);
    await upload(sam, "Resume.pdf");
    await upload(sam, "Old letter.pdf");
    await upload(kim, "Kim resume.pdf");
    expect((await recordHire(hm, sam, { reason: "Vote", startDate: HIRE_START })).ok).toBe(true);
    await startOnboarding(hm, sam, { templateId: STARTER_TEMPLATE_ID });
    const task = await addOnboardingTask(hm, sam, { title: "Photo for your badge", assigneeKind: "new_hire", hireTaskKind: "upload", dueDate: addDays(HIRE_START, -3) });
    if (!task.ok) throw new Error("no task");
    const token = (await getDb().transaction((tx) => issueLinkTx(tx, sam)))!.token;
    expect((await uploadTaskFile(token, task.data.taskId, { name: "Badge.pdf", bytes: PDF }, { ip: null })).status).toBe(200);
    await upload(sam, "Added later.pdf");
    const letter = (await listDocuments(hm, sam)).find((d) => d.fileName === "Old letter.pdf")!;
    await upload(sam, "New letter.pdf", letter.id);
    await upload(kim, "Kim later.pdf");

    const hired = await onLink(hm, linkId, sam);
    expect(hired.all.map((d) => d.fileName)).toHaveLength(4);
    expect(hired.listed).toEqual(["Resume.pdf"]);
    expect(hired.opens).toEqual(["Resume.pdf"]);

    // Someone not hired is as before.
    const other = await onLink(hm, linkId, kim);
    expect(other.listed).toEqual(["Kim later.pdf", "Kim resume.pdf"]);
    expect(other.opens).toEqual(other.listed);

    // Reopened (no screen does this to a hire today): later staff files return, the new-hire upload never does.
    await getDb().update(application).set({ outcome: null, outcomeReason: null, decidedAt: null }).where(eq(application.id, sam));
    const reopened = await onLink(hm, linkId, sam);
    expect(reopened.listed).toEqual(["Added later.pdf", "New letter.pdf", "Resume.pdf"]);
    expect(reopened.opens).toEqual(reopened.listed);
  });
});
