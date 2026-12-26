// What is refused for an archived applicant.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { getApplicantPage, openApplicantLink, requestLinkAgain } from "@/data/access/applicant";
import { confirmImport } from "@/data/access/import-confirm";
import { previewImport } from "@/data/access/import";
import { declineApplication, moveStage, recordHire, reopenApplication, setRating } from "@/data/access/moves";
import { sendMessage } from "@/data/access/messages";
import { saveStages } from "@/data/access/roles";
import { sendStep } from "@/data/access/steps";
import { STARTER_TEMPLATES } from "@/data/comms/starter-templates";
import { issueLinkTx } from "@/data/hiring/applicant-links";
import { addCandidate, archiveCandidate, unarchiveCandidate } from "@/data/access/candidates";
import { getRole } from "@/data/access/roles";
import { applicantLink, application } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { auditEvents, openRole } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";
import { NOW, setup, events, suiteHooks } from "./archive-setup";

describe("archive an applicant (story 6.11)", () => {
  suiteHooks();

  it("E06-REQ-28: a hand add with an archived person's email is refused; the same person already in the role opens their profile", async () => {
    const { hm, roleA, sam } = await setup();
    const roleC = await openRole(hm, "Organist");
    await archiveCandidate(hm, sam);
    for (const confirmSamePerson of [false, true]) {
      const result = await addCandidate(hm, roleC.id, { name: "Sam Again", email: "SAM@example.org", confirmSamePerson });
      expect(result).toMatchObject({ ok: false, error: { code: "person_archived", fields: { email: expect.stringContaining("archived") } } });
    }
    expect(await getDb().select().from(application).where(eq(application.roleId, roleC.id))).toEqual([]);
    expect(await addCandidate(hm, roleA.id, { name: "Sam Again", email: "sam@example.org" })).toEqual({ ok: true, data: { status: "duplicate", applicationId: sam, roleId: roleA.id } });
  });

  it("unknown or malformed application ids are not found, with no allowed event", async () => {
    const { hm } = await setup();
    expect(await archiveCandidate(hm, "nope")).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await archiveCandidate(hm, "0193f1e2-0000-7000-8000-000000000000")).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await events("candidate.archived")).filter((e) => e.outcome === "allowed")).toEqual([]);
  });

  it("full review 1: archive ends the applicant's links; an archived person gets no link again; unarchive doesn't revive old links, a new one works", async () => {
    const { hm, sam, samB } = await setup();
    const issued = await getDb().transaction((tx) => issueLinkTx(tx, sam));
    const issuedB = await getDb().transaction((tx) => issueLinkTx(tx, samB));
    expect(await openApplicantLink(issued!.token, { ip: null })).toBe(true);

    await archiveCandidate(hm, sam);
    const links = await getDb().select().from(applicantLink);
    expect(links.every((l) => l.replacedAt !== null)).toBe(true);
    expect(await openApplicantLink(issuedB!.token, { ip: null })).toBe(false);
    expect(await getApplicantPage(issued!.token, { ip: null })).toMatchObject({ state: "refused" });

    // A link issued while archived (e.g. by the public form) is refused as archived.
    const fresh = await getDb().transaction((tx) => issueLinkTx(tx, sam));
    expect(await getApplicantPage(fresh!.token, { ip: null })).toEqual({ state: "refused", rule: "archived" });
    const refused = (await events("applicant_link.refused")).at(-1)!;
    expect(refused.details).toMatchObject({ rule: "archived" });

    // "Email me my link again" sends nothing for an archived person.
    const before = (await getDb().select().from(applicantLink)).length;
    expect(await requestLinkAgain({ email: "sam@example.org", honeypot: "", ip: null })).toMatchObject({ status: 200 });
    expect(await getDb().select().from(applicantLink)).toHaveLength(before);

    await unarchiveCandidate(hm, sam);
    expect(await getApplicantPage(issued!.token, { ip: null })).toMatchObject({ state: "refused", rule: "replaced" });
    const resent = await getDb().transaction((tx) => issueLinkTx(tx, sam));
    expect(await getApplicantPage(resent!.token, { ip: null })).toMatchObject({ state: "ok" });
  });

  it("full review 2: an import row matching an archived person is marked in the preview and not imported", async () => {
    const { hm, sam } = await setup();
    const roleC = await openRole(hm, "Organist");
    await archiveCandidate(hm, sam);
    const csv = { text: "name,email address\nSam Spam,SAM@example.org\nNew Person,new@example.org\n", name: "export.csv" };
    const preview = await previewImport(hm, roleC.id, { csv, choices: "{}", entries: "[]" });
    if (!preview.ok) throw new Error(JSON.stringify(preview));
    expect(preview.data.rows.map((r) => [r.status, r.cause])).toEqual([
      ["skipped", "matches an archived candidate. Unarchive them first"],
      ["create", null],
    ]);
    const done = await confirmImport(hm, roleC.id, { csv, choices: "{}", assignments: "{}", zip: null });
    expect(done).toMatchObject({ ok: true, data: { imported: 1, skippedRows: 1 } });
    const inRole = await getDb().select({ personId: application.personId }).from(application).where(eq(application.roleId, roleC.id));
    expect(inRole).toHaveLength(1);
  });

  it("full review 7: messages, steps and moves are refused for an archived candidate and the refusals are recorded; rating still works", async () => {
    const { hm, sam } = await setup();
    await archiveCandidate(hm, sam);
    const ARCHIVED = { ok: false, error: { code: "forbidden", message: "This candidate is archived. Unarchive them to make changes." } };
    const message = { messageId: uuidv7(), templateId: STARTER_TEMPLATES[0].id, kind: "update", subject: "Hello", body: "Hi" };
    expect(await sendMessage(hm, sam, message)).toMatchObject(ARCHIVED);
    expect(await sendStep(hm, sam, uuidv7())).toMatchObject(ARCHIVED);
    expect(await moveStage(hm, sam, { stageId: uuidv7(), reason: "x" })).toMatchObject(ARCHIVED);
    expect(await declineApplication(hm, sam, { reason: "x" })).toMatchObject(ARCHIVED);
    expect(await recordHire(hm, sam, { reason: "x", startDate: HIRE_START })).toMatchObject(ARCHIVED);
    expect(await reopenApplication(hm, sam, { reason: "x" })).toMatchObject(ARCHIVED);
    const refusals = (await auditEvents()).filter((e) => e.outcome === "refused" && (e.details as { rule?: string }).rule === "archived");
    expect(refusals.map((e) => e.action).sort()).toEqual(
      ["application.declined", "application.hired", "application.reopened", "application.stage_changed", "candidate_step.sent", "message.created"].sort(),
    );
    const [app] = await getDb().select().from(application).where(eq(application.id, sam));
    expect(app.outcome).toBeNull();
    expect(await setRating(hm, sam, { rating: "maybe" })).toMatchObject({ ok: true });
    await unarchiveCandidate(hm, sam);
    expect(await declineApplication(hm, sam, { reason: "Not a fit" })).toMatchObject({ ok: true });
  });

  it("full review 5: removing a stage held only by archived candidates names them", async () => {
    const { hm, roleB, samB } = await setup();
    await archiveCandidate(hm, samB);
    const page = (await getRole(hm, roleB.id, NOW))!;
    const stages = page.role.currentVersion.definition.stages;
    const result = await saveStages(hm, roleB.id, { ...page.role.currentVersion.definition, stages: stages.slice(1) });
    expect(result).toMatchObject({ ok: false, error: { code: "stage_in_use", message: expect.stringContaining("1 candidate is in it, 1 of them archived. Move them, or unarchive and move the archived one, first.") } });
  });
});
