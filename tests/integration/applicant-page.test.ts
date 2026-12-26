// What the applicant's page shows, and how it is served.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { POST as stepRoute } from "@/app/(apply)/my/steps/[stepId]/route";
import { getApplicantPage } from "@/data/access/applicant";
import { listDocuments, uploadDocument } from "@/data/access/documents";
import { INTAKE_CONFIRMATION } from "@/data/access/public";
import { updateRolePublic } from "@/data/access/roles";
import { saveSteps, sendStep } from "@/data/access/steps";
import { application } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import nextConfig from "@/next.config";
import { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, openRole, textOf } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { PDF, SAM, RESUME_NAME, STAFF_DOC, RESULT_NAME, apply, runTasks, tokensTo, setup, freshToken, suiteHooks } from "./applicant-page-setup";

describe("story 4.2: the applicant's own page", () => {
  suiteHooks();

  it("E04-REQ-20: the page is the link's application only, whatever else exists", async () => {
    const { hm } = await setup();
    const other = await openRole(hm, "Organist");
    await addCandidateOk(hm, other.id, { name: "Bea Other", email: "bea@example.org" });
    const sam = await freshToken();
    const page = await getApplicantPage(sam, { ip: null });
    expect(page).toMatchObject({ state: "ok", view: { roleTitle: "Youth Pastor", documents: [{ name: RESUME_NAME }] } });
    expect(textOf(page)).not.toMatch(/Organist|Bea|Hana|Applied|stage/i);
  });

  it("E04-REQ-21: /my and /my/* are private, no-store; every page stays noindex", async () => {
    const rules = await nextConfig.headers!();
    for (const source of ["/my", "/my/:path*"]) {
      expect(rules.find((r) => r.source === source)?.headers).toContainEqual({ key: "Cache-Control", value: "private, no-store" });
    }
    // E12-REQ-10: noindex is its own rule now; it covers /my (the job pages are the only exception).
    const noindex = rules.filter((r) => r.headers.some((h) => h.key === "X-Robots-Tag" && h.value === "noindex, nofollow"));
    expect(noindex.some((r) => r.source.startsWith("/:path((?!") && new RegExp(`^/${r.source.slice("/:path(".length, -1)}$`).test("/my"))).toBe(true);
  });
  it("E04-REQ-20, INV-8: /my lists the resume and the step result file the applicant sent, never a document staff uploaded", async () => {
    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const role = await openRole(hm, "Youth Pastor");
    const assessments = { id: uuidv7(), kind: "assessments" as const, title: "Assessments", instructions: "", openOnApply: false };
    expect((await saveSteps(hm, role.id, { candidateSteps: [assessments], formQuestions: [] })).ok).toBe(true);
    expect((await updateRolePublic(hm, role.id, { publicDescription: "Lead our youth.", takesApplications: true })).ok).toBe(true);
    expect(await apply(role.id)).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
    const [{ id: applicationId }] = await getDb().select().from(application).where(eq(application.roleId, role.id));
    await runTasks();
    await clearEmails();
    expect((await uploadDocument(hm, applicationId, { name: STAFF_DOC, bytes: PDF })).ok).toBe(true);
    expect((await sendStep(hm, applicationId, assessments.id)).ok).toBe(true);
    await runTasks();
    const token = (await tokensTo(SAM.email)).at(-1)!;
    const form = new FormData();
    form.set("a_disc_primary", "D");
    form.set("a_disc_file", new File([PDF as Uint8Array<ArrayBuffer>], RESULT_NAME));
    const encoded = new Request("http://x/", { method: "POST", body: form });
    const body = new Uint8Array(await encoded.arrayBuffer());
    const posted = await stepRoute(
      new Request(`${TEST_BASE_URL}/my/steps/${assessments.id}`, {
        method: "POST",
        headers: { host: "localhost:3000", origin: TEST_BASE_URL, "content-type": encoded.headers.get("content-type")!, "content-length": String(body.byteLength), cookie: `hd_applicant=${token}` },
        body,
      }),
      { params: Promise.resolve({ stepId: assessments.id }) },
    );
    expect(posted.status).toBe(200);
    // Staff see all three; the applicant sees only their own two.
    expect((await listDocuments(hm, applicationId)).map((d) => d.fileName).sort()).toEqual([STAFF_DOC, RESULT_NAME, RESUME_NAME].sort());
    const page = await getApplicantPage(token, { ip: null });
    expect(page.state).toBe("ok");
    if (page.state !== "ok") return;
    expect(page.view.documents).toEqual([{ name: RESUME_NAME }, { name: RESULT_NAME }]);
    expect(JSON.stringify(page)).not.toContain("Interview notes");
    const viewed = (await auditEvents()).filter((e) => e.action === "applicant_page.viewed");
    expect(viewed.at(-1)?.details.documentCount).toBe(2);
  });
});
