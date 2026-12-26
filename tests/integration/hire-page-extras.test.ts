// The calendar file, the staff preview, good to know and exports.

import { eq } from "drizzle-orm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Welcome } from "@/app/(apply)/my/welcome";
import { getApplicantPage, getFirstDayIcs } from "@/data/access/applicant";
import { cancelOnboarding, saveWelcomeDetails, startOnboarding } from "@/data/access/onboarding";
import { getHirePagePreview, getOnboarding } from "@/data/access/onboarding-reads";
import { getGoodToKnow, saveGoodToKnow } from "@/data/access/good-to-know";
import { saveRoleTeam } from "@/data/access/role-team";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { deleteApplicationDataTx } from "@/data/hiring/purge-delete";
import { applicantLink, application, onboarding } from "@/data/hiring/schema";
import { addDays } from "@/data/hiring/start-date";
import { getDb } from "@/data/platform/db";
import { candidateRecordTx } from "@/data/records/candidate-export";
import { systemSnapshotTx } from "@/data/records/system-export";
import { actorFor, addUser, auditEvents } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";
import { context, setup, blank, welcome, calendar, suiteHooks } from "./hire-page-setup";

describe("the new hire's page (story 20.1)", () => {
  suiteHooks();

  it("gives a calendar file holding the time, place and title only; all day without a time", async () => {
    const { hm, lee, morgan, id } = await setup();
    const token = await welcome(hm, id);
    const day = HIRE_START.replace(/-/g, "");
    const allDay = await calendar(token);
    expect(allDay.status).toBe(200);
    expect(allDay.headers.get("content-type")).toContain("text/calendar");
    expect(await allDay.text()).toContain(`DTSTART;VALUE=DATE:${day}\r\nDTEND;VALUE=DATE:${addDays(HIRE_START, 1).replace(/-/g, "")}`);

    await saveWelcomeDetails(hm, id, {
      ...blank,
      arrivalTime: "08:30",
      place: "East entrance",
      bring: "A photo ID",
      note: "Secret note",
      noteFromUserId: lee.id,
      buddyUserId: morgan.id,
      schedule: [{ time: "09:00", title: "Tour with Morgan" }, { time: "15:00", title: "Done early" }],
    });
    const text = await (await calendar(token)).text();
    expect(text).toContain("SUMMARY:First day at Christ Community Church");
    expect(text).toContain("LOCATION:East entrance");
    expect(text).toMatch(new RegExp(`DTSTART:${day}T1[34]3000Z`));
    expect(text).toMatch(new RegExp(`DTEND:${day}T2[01]0000Z`));
    expect(text).not.toMatch(/ATTENDEE|ORGANIZER|DESCRIPTION|photo|Secret|Morgan|Jordan|@example/i);
    expect((await calendar("x".repeat(43))).status).toBe(403);
    expect((await calendar("")).status).toBe(403);
    expect((await auditEvents()).filter((e) => e.action === "first_day.ics_downloaded" && e.outcome === "allowed")).toHaveLength(1);
  });

  it("a cancelled onboarding shows no welcome page and no calendar file, and no preview", async () => {
    const { hm, id } = await setup();
    await startOnboarding(hm, id, { templateId: STARTER_TEMPLATE_ID });
    const token = await welcome(hm, id);
    expect((await cancelOnboarding(hm, id, { reason: "Withdrew" })).ok).toBe(true);
    expect(await getFirstDayIcs(token, context)).not.toMatchObject({ state: "ok" });
    expect(await getHirePagePreview(hm, id)).toBeNull();
    const page = await getApplicantPage(token, context);
    if (page.state === "ok") expect(page.view.welcome).toBeNull();
  });

  it("See their page: before sending, without the hire's link, and refused without access", async () => {
    const { hm, ivy, morgan, role, id } = await setup();
    await startOnboarding(hm, id, { templateId: STARTER_TEMPLATE_ID });
    const links = async () => (await getDb().select().from(applicantLink).where(eq(applicantLink.applicationId, id))).map((l) => ({ ...l }));
    const before = await links();
    const preview = (await getHirePagePreview(hm, id))!;
    expect(preview).toMatchObject({ roleId: role.id, sent: false, welcome: { firstName: "Jordan" } });
    expect(preview.tasks.length).toBeGreaterThan(0);
    // Every task of the hire's and none of staff's.
    const staffTasks = (await getOnboarding(hm, id))!.tasks.filter((t) => t.assigneeKind !== "new_hire");
    expect(staffTasks.length).toBeGreaterThan(0);
    for (const t of staffTasks) expect(preview.tasks.map((p) => p.id)).not.toContain(t.id);
    const html = renderToStaticMarkup(createElement(Welcome, { welcome: preview.welcome, tasks: preview.tasks, preview: true }));
    expect(html).not.toContain('href="/my/');
    expect(await links()).toEqual(before);
    expect((await auditEvents()).filter((e) => e.action.startsWith("applicant_"))).toEqual([]);
    expect((await getDb().select().from(onboarding).where(eq(onboarding.applicationId, id)))[0].welcomeSentAt).toBeNull();

    await expect(getHirePagePreview(ivy, id)).rejects.toThrow();
    await expect(getHirePagePreview(actorFor(morgan), id)).rejects.toThrow();
    await expect(getHirePagePreview(null, id)).rejects.toThrow();
    // A role limited to its team: a hiring manager outside it sees nothing.
    const other = actorFor(await addUser({ email: "other@example.org", name: "Other Manager", appRole: "hiring_manager" }));
    expect((await saveRoleTeam(hm, role.id, { leadId: hm.userId, memberIds: [], limited: true })).ok).toBe(true);
    await expect(getHirePagePreview(other, id)).rejects.toThrow();
    expect(await getHirePagePreview(hm, id)).not.toBeNull();
  });

  it("Good to know: managers only, six at most, not overwritten, and only a count in the log", async () => {
    const { hm, ivy } = await setup();
    const items = [{ question: "Parking secret", answer: "East lot answer" }];
    await expect(getGoodToKnow(ivy)).rejects.toThrow();
    expect(await saveGoodToKnow(ivy, { items, updatedAt: null })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await saveGoodToKnow(hm, { items: Array.from({ length: 7 }, () => items[0]), updatedAt: null })).toMatchObject({ ok: false });
    expect(await saveGoodToKnow(hm, { items: [{ question: "q".repeat(101), answer: "a" }], updatedAt: null })).toMatchObject({ ok: false, error: { fields: { items: expect.stringContaining("question") } } });
    expect(await saveGoodToKnow(hm, { items: [{ question: "q", answer: "a".repeat(601) }], updatedAt: null })).toMatchObject({ ok: false, error: { fields: { items: expect.stringContaining("answer") } } });
    expect(await saveGoodToKnow(hm, { items, updatedAt: null })).toMatchObject({ ok: true });
    expect(await saveGoodToKnow(hm, { items: [], updatedAt: null })).toMatchObject({ ok: false, error: { code: "good_to_know_changed" } });
    const saved = await getGoodToKnow(hm);
    expect(saved.items).toEqual(items);
    expect(await saveGoodToKnow(hm, { items: [], updatedAt: saved.updatedAt })).toMatchObject({ ok: true });
    const log = JSON.stringify(await auditEvents());
    expect(log).not.toContain("Parking secret");
    expect(log).not.toContain("East lot answer");
  });

  it("the new text is in the exports, never in the log, and goes with the application when purged", async () => {
    const { hm, lee, morgan, taylor, id } = await setup();
    await saveWelcomeDetails(hm, id, { ...blank, note: "Note to export", noteFromUserId: lee.id, buddyUserId: morgan.id, supervisorUserId: taylor.id });
    await saveGoodToKnow(hm, { items: [{ question: "Exported question", answer: "Exported answer" }], updatedAt: null });
    expect(JSON.stringify(await auditEvents())).not.toContain("Note to export");
    const [{ personId }] = await getDb().select({ personId: application.personId }).from(application).where(eq(application.id, id));
    const record = JSON.stringify((await getDb().transaction((tx) => candidateRecordTx(tx, personId, { withOnboarding: true })))!.data);
    for (const text of ["Note to export", "Pastor Lee", "Morgan Reed", "Taylor Moss"]) expect(record).toContain(text);
    expect(JSON.stringify((await getDb().transaction((tx) => systemSnapshotTx(tx))).goodToKnow)).toContain("Exported answer");
    await getDb().transaction((tx) => deleteApplicationDataTx(tx, id));
    expect(await getDb().select().from(onboarding).where(eq(onboarding.applicationId, id))).toEqual([]);
  });
});
