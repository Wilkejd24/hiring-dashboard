// Assessments sent with the application form.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { POST as applyRoute } from "@/app/(apply)/jobs/[roleId]/apply/send/route";
import { getApplication } from "@/data/access/candidates";
import { document } from "@/data/core/schema";
import { assessmentKeys, assessmentSummary } from "@/data/hiring/assessments";
import { application, assessmentResult } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { auditEvents } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { PDF, SECRETS, pdfOf, pngOf, DOCX, fileOf, apply, store, listedRole, setup, suiteHooks } from "./assessments-setup";

describe("story 4.4: intro video and assessments", () => {
  suiteHooks();

  it("E04-REQ-25: the form offers the five, all optional: leaving all blank applies fine and records nothing", async () => {
    const { applicationId } = await setup({ a_enneagram_type: "", a_disc_primary: "", a_other_name: "" });
    expect(await getDb().select().from(assessmentResult)).toEqual([]);
    expect((await auditEvents()).find((e) => e.action === "application.applied")!.details).toMatchObject({ applicationId, assessmentCount: 0, resultFileCount: 0, documentCount: 1 });
  });

  it("E04-REQ-34: Enneagram 4 wing 5 on the form, nothing else: one result source form, shown on the profile", async () => {
    const { hm, applicationId } = await setup({ a_enneagram_type: "4", a_enneagram_wing: "5", a_enneagram_notes: SECRETS.formNotes });
    const rows = await getDb().select().from(assessmentResult);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ applicationId, assessment: "enneagram", fields: { type: 4, wing: 5 }, notes: SECRETS.formNotes, source: "form", recordedBy: null, documentId: null, supersededAt: null });
    expect((await auditEvents()).find((e) => e.action === "application.applied")!.details).toMatchObject({ assessmentCount: 1, resultFileCount: 0 });
    const profile = await getApplication(hm, applicationId);
    expect(profile!.assessments).toEqual([expect.objectContaining({ assessment: "enneagram", fields: { type: 4, wing: 5 }, source: "form", supersededAt: null, document: null })]);
    expect(assessmentSummary(profile!.assessments[0].assessment, profile!.assessments[0].fields)).toBe("4 wing 5");
  });

  it("E04-REQ-34: bad values on the form are a 400 with a field message, and nothing is stored", async () => {
    const { role } = await listedRole();
    const bad: [Record<string, string>, string][] = [
      [{ a_working_genius_geniuses_1: "Wonder", a_working_genius_geniuses_2: "Invention", a_working_genius_geniuses_3: "Tenacity" }, "a_working_genius_geniuses"],
      [{ a_clifton_strengths_themes_1: "Achiever", a_clifton_strengths_themes_2: "Juggling" }, "a_clifton_strengths_themes"],
      [{ a_enneagram_type: "10" }, "a_enneagram_type"],
      [{ a_disc_primary: "X" }, "a_disc_primary"],
      [{ a_enneagram_type: "4", a_enneagram_wing: "7" }, "a_enneagram_wing"],
    ];
    for (const [fields, key] of bad) {
      const answer = await apply(role.id, fields);
      expect(answer.status, key).toBe(400);
      expect(answer.body.error.fields[key], key).toEqual(expect.any(String));
    }
    expect(await getDb().select().from(application)).toEqual([]);
    expect(await getDb().select().from(assessmentResult)).toEqual([]);
    expect(store.keys()).toEqual([]);
    expect((await auditEvents()).filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual(Array(5).fill("invalid_input"));
  });

  it("E04-REQ-34: a 3 MB PDF on the form is attached as a document linked to the result; a 12 MB PNG and a .docx are refused naming the file, nothing stored", async () => {
    const { role } = await listedRole();
    const big = await apply(role.id, { a_disc_primary: "D" }, { a_disc_file: fileOf(pngOf(12 * 1024 * 1024), SECRETS.pngName) });
    expect(big.status).toBe(400);
    expect(big.body.error.fields.a_disc_file).toBe(`"${SECRETS.pngName}" is larger than the 10 MB limit.`);
    const docx = await apply(role.id, {}, { a_other_file: fileOf(DOCX, SECRETS.docxName), a_other_name: SECRETS.otherName } as never);
    expect(docx.status).toBe(400);
    expect(docx.body.error.fields.a_other_file).toBe(`"${SECRETS.docxName}" isn't a PDF, JPEG or PNG file.`);
    expect(await getDb().select().from(application)).toEqual([]);
    expect(store.keys()).toEqual([]);
    expect((await auditEvents()).filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual(["file", "file"]);

    const ok = await apply(role.id, { a_clifton_strengths_themes_1: "Achiever" }, { a_clifton_strengths_file: fileOf(pdfOf(3 * 1024 * 1024), SECRETS.pdfName) });
    expect(ok.status).toBe(200);
    const [result] = await getDb().select().from(assessmentResult);
    expect(result).toMatchObject({ assessment: "clifton_strengths", source: "form", documentId: expect.any(String) });
    const [doc] = await getDb().select().from(document).where(eq(document.id, result.documentId!));
    expect(doc).toMatchObject({ fileName: SECRETS.pdfName, mediaType: "application/pdf", uploadedBy: null, sizeBytes: 3 * 1024 * 1024 });
    expect(store.keys()).toHaveLength(2); // the resume and the result file
    expect((await auditEvents()).find((e) => e.action === "application.applied")!.details).toMatchObject({ assessmentCount: 1, resultFileCount: 1, documentCount: 2 });
  });

  it("the form takes at most 7 files", async () => {
    const { role } = await listedRole();
    const files: Record<string, File> = { coverLetter: fileOf(PDF, "c.pdf") };
    for (const k of assessmentKeys) files[`a_${k}_file`] = fileOf(PDF, `${k}.pdf`);
    files.extra = fileOf(PDF, "x.pdf");
    expect(await apply(role.id, {}, files)).toMatchObject({ status: 400, body: { ok: false, error: { code: "too_many_files" } } });
    expect(await getDb().select().from(application)).toEqual([]);
  });

  it("review: the apply form's 413 says the files add up to more than 30 MB; too many assessment fields is a 400", async () => {
    const { role } = await listedRole();
    const response = await applyRoute(
      new Request(`${TEST_BASE_URL}/jobs/${role.id}/apply/send`, {
        method: "POST",
        headers: { host: "localhost:3000", origin: TEST_BASE_URL, "content-type": "multipart/form-data; boundary=x", "content-length": String(31_457_281) },
        body: "--x--",
      }),
      { params: Promise.resolve({ roleId: role.id }) },
    );
    expect(response.status).toBe(413);
    expect((await response.json()).error.message).toBe("Your files add up to more than 30 MB. Send fewer or smaller files.");
    const fields: Record<string, string> = {};
    for (let i = 1; i <= 61; i++) fields[`a_clifton_strengths_themes_${i}`] = "Woo";
    expect(await apply(role.id, fields)).toMatchObject({ status: 400, body: { error: { code: "too_many_fields", message: "Too many assessment fields." } } });
    expect(await apply(role.id, { a_disc_primary: "D" }, { a_disc_file: fileOf(new Uint8Array(0), "empty.pdf") })).toMatchObject({
      status: 400,
      body: { error: { fields: { a_disc_file: '"empty.pdf" is empty.' } } },
    });
    expect(await getDb().select().from(application)).toEqual([]);
  });
});
