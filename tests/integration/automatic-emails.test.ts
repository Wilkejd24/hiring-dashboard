import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { listAutomaticEmails, resetAutomaticEmail, saveAutomaticEmail } from "@/data/access/automatic-emails";
import { acknowledgmentSubject, acknowledgmentText } from "@/data/access/acknowledgment";
import { linkEmailBody } from "@/data/access/applicant";
import { stepEmailBody } from "@/data/access/steps";
import {
  AUTO_EMAILS,
  AUTO_EMAIL_KEYS,
  sampleValues,
} from "@/data/comms/automatic-emails/wording";
import {
  AUTO_LINK_MISSING,
  AUTO_LOCATION_WARNING,
  checkAutoEmail,
} from "@/data/comms/automatic-emails/checks";
import { renderAutoText, renderAutoEmail } from "@/data/comms/automatic-emails/render";
import { automaticTemplateTx } from "@/data/comms/automatic-templates";
import { messageEmail } from "@/data/comms/email-body";
import * as now from "@/data/comms/interview-emails/to-candidate";
import { automaticEmailTemplate } from "@/data/comms/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addUser, auditEvents, resetDatabase } from "./helpers";
import * as legacy from "./fixtures/legacy-interview-emails";

/**
 * The automatic emails are editable. Untouched, they come out exactly as the old hard-coded text did (compared here
 * with a frozen copy of the old builders over many inputs); edited, they use the saved wording, escape HTML, blank
 * a field with nothing to show and refuse unknown fields.
 */

const START = new Date("2027-03-09T20:00:00Z");
const WAS = new Date("2027-03-08T16:00:00Z");
const base = { title: "Interview", candidateName: "Jordan Lee", roleTitle: "Youth Pastor", startsAt: START, lengthMinutes: 30, meetUrl: null as string | null, firstName: "Jordan", schedulerFirstName: "Alex", ownerEmail: "cal@example.org" };

const places = [
  { placeKind: "phone" as const, place: "(555) 010-1234" },
  { placeKind: "phone" as const, place: "after lunch" },
  { placeKind: "video" as const, place: "https://meet.example.org/abc" },
  { placeKind: "in_person" as const, place: "123 Main Street" },
  { placeKind: "meet" as const, place: null, meetUrl: "https://meet.google.com/abc" },
  { placeKind: "meet" as const, place: null },
];
const variants = places.flatMap((p) =>
  [null, "Phone"].flatMap((typeName) =>
    [null, "Please bring ID.\nSecond line."].flatMap((note) =>
      [[], ["Pat Lee"], ["Pat Lee", "Sam Rivera"]].flatMap((interviewerNames) =>
        (["google", "ics"] as const).flatMap((via) => [null, "https://x.example"].map((b) => ({ ...base, ...p, typeName, note, interviewerNames, via, base: b }))),
      ),
    ),
  ),
);

/** The defaults now end with the church's name as a sign-off; the rest is as before. */
const signed = (mail: { subject: string; body: string }) => ({ subject: mail.subject, body: `${mail.body}\n\nChrist Community Church` });

describe("untouched automatic emails come out as before, plus the sign-off", () => {
  it("booked, moved, details changed", () => {
    expect(variants.length).toBeGreaterThan(200);
    for (const v of variants) {
      expect(now.candidateInterviewEmail(v)).toEqual(signed(legacy.candidateInterviewEmail(v)));
      const moved = { ...v, was: { startsAt: WAS, lengthMinutes: 45 } };
      expect(now.candidateChangedEmail(moved)).toEqual(signed(legacy.candidateChangedEmail(moved)));
      expect(now.candidateChangedEmail({ ...v, was: null })).toEqual(signed(legacy.candidateChangedEmail({ ...v, was: null })));
    }
  });

  it("offer (open and slots), withdrawn, cancelled", () => {
    for (const v of variants) {
      for (const offerMode of ["open", "slots"] as const) {
        const offer = { ...v, offerMode, windowDays: 14, slots: [START, WAS], url: "https://x.example/my/open/T" };
        expect(now.offerInterviewEmail(offer)).toEqual(signed(legacy.offerInterviewEmail(offer)));
      }
      const cancel = { firstName: v.firstName, roleTitle: v.roleTitle, startsAt: START, note: v.note, schedulerFirstName: "Alex", via: v.via, base: v.base };
      expect(now.candidateCancelledEmail(cancel)).toEqual(signed(legacy.candidateCancelledEmail(cancel)));
      const withdrawn = { firstName: "Jordan", roleTitle: "Youth Pastor", note: v.note };
      expect(now.withdrawnInterviewEmail(withdrawn)).toEqual(signed(legacy.withdrawnInterviewEmail(withdrawn)));
    }
  });

  it("application received, link and step emails", () => {
    const steps = [{ id: "a", kind: "questionnaire" as const, title: "Q" }];
    for (const roleTitle of ["Youth Pastor", "Youth\r\nPastor \t (part  time)\n", "Ж".repeat(300)]) {
      for (const replies of [true, false]) {
        for (const openStepIds of [[], ["a"]]) {
          const lines = [`Thank you for applying for ${roleTitle} at Christ Community Church.`, "", "We have your application and will be in touch."];
          if (openStepIds.length) lines.push("", "There is something for you to do on your application page.");
          lines.push("", "Your application page (personal; please don't forward it):", "https://x.example/my/open/T");
          if (replies) lines.push("", "Questions? Reply to this email.");
          expect(acknowledgmentText({ roleTitle, steps, openStepIds, link: "https://x.example/my/open/T", replies })).toBe(lines.join("\n"));
        }
      }
      const old = `We received your application for ${roleTitle}`.replace(/\s+/g, " ").trim();
      const chars = [...old];
      expect(acknowledgmentSubject(roleTitle)).toBe(chars.length <= 200 ? old : `${chars.slice(0, 199).join("").trimEnd()}…`);
      expect(linkEmailBody(roleTitle, "U")).toBe([`Here is your personal link for your application for ${roleTitle}:`, "", "U", "", "This link is personal. Don't forward it.", "", "Christ Community Church"].join("\n"));
      expect(stepEmailBody(roleTitle, "Step", "U")).toBe(
        [`There is a next step in your application for ${roleTitle}: Step.`, "", "Open your personal page to complete it:", "", "U", "", "This link is personal. Don't forward it.", "", "Christ Community Church"].join("\n"),
      );
    }
  });
});

describe("rendering and checks", () => {
  it("a field with nothing to show renders blank; an empty label line is left out", () => {
    expect(renderAutoText("Hello {first_name}, call {phone}.", { first_name: "Sam" })).toBe("Hello Sam, call .");
    expect(renderAutoText("A\n\nPhone: {phone}\n\nB", {})).toBe("A\n\nB");
    expect(renderAutoText("Phone: {phone}", { phone: "555" })).toBe("Phone: 555");
  });

  it("a value is never read for fields, and an unknown field at send time is blank", () => {
    expect(renderAutoText("{note} {role}", { note: "{role}", role: "Cook" })).toBe("{role} Cook");
    expect(renderAutoText("x {nope} y", {})).toBe("x  y");
  });

  it("wording that fills in to nothing falls back to the default", () => {
    const mail = renderAutoEmail("interview_booked", { subject: "{interview_line}", body: "{who_line}" }, { first_name: "Sam", role: "Cook" });
    expect(mail.subject).toBe("Your interview is booked");
    expect(mail.body).toContain("Hello Sam,");
  });

  it("an unknown field is a validation error, in the subject and in the message", () => {
    const bad = checkAutoEmail("interview_booked", { subject: "Hi {firstname}", body: "Hello {first_name} {First Name} {step_title}\n{location}" });
    expect(bad.errors.subject).toBe("{firstname} isn't a field for this email. Use only the fields listed.");
    expect(bad.errors.body).toBe("{First Name}, {step_title} aren't fields for this email. Use only the fields listed.");
  });

  it("a link email needs {applicant_link}", () => {
    expect(checkAutoEmail("step_sent", { subject: "s", body: "No link" }).errors.body).toBe(AUTO_LINK_MISSING);
    expect(checkAutoEmail("step_sent", { subject: "s", body: "Here {applicant_link}" }).errors).toEqual({});
  });

  it("a phone, video or in-person email with no location field warns; it does not block", () => {
    for (const key of ["interview_booked", "interview_moved", "interview_changed", "interview_offer"] as const) {
      const none = checkAutoEmail(key, { subject: "s", body: "Hello {first_name}\n{applicant_link}" });
      expect(none.errors).toEqual({});
      expect(none.warnings).toEqual([AUTO_LOCATION_WARNING]);
      for (const f of ["{location}", "{phone}", "{video_link}", "{address}"]) {
        if (f === "{meet_link}" && key === "interview_offer") continue;
        expect(checkAutoEmail(key, { subject: "s", body: `Where: ${f}\n{applicant_link}` }).warnings).toEqual([]);
      }
    }
    expect(checkAutoEmail("interview_cancelled", { subject: "s", body: "Cancelled" }).warnings).toEqual([]);
  });

  it("every default passes its own checks and its preview fills every field", () => {
    for (const key of AUTO_EMAIL_KEYS) {
      const def = AUTO_EMAILS[key];
      expect(checkAutoEmail(key, def), key).toEqual({ errors: {}, warnings: [] });
      const mail = renderAutoEmail(key, null, sampleValues(key));
      expect(mail.body, key).not.toMatch(/\{[a-z_]+\}/);
      expect(mail.subject, key).not.toMatch(/\{[a-z_]+\}/);
    }
  });

  it("HTML in a template or a field is escaped in the email's HTML", () => {
    const mail = renderAutoEmail("interview_cancelled", { subject: "Hi <b>{first_name}</b>", body: "<script>alert(1)</script> {note_section}" }, { first_name: "Sam", note_section: "A note from Alex:\n<img src=x onerror=1> & more" });
    const html = messageEmail("sam@example.org", mail.subject, mail.body).html;
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("&lt;img src=x onerror=1&gt; &amp; more");
  });
});

describe("saving, resetting and who may", () => {
  beforeEach(resetDatabase);

  const setup = async () => ({
    hm: actorFor(await addUser({ email: "hm@example.org", name: "Hiring Manager", appRole: "hiring_manager" })),
    admin: actorFor(await addUser({ email: "admin@example.org", name: "Admin", appRole: "admin" })),
    chad: actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" })),
  });
  const events = async () => (await auditEvents()).filter((e) => e.action.startsWith("automatic_email."));

  it("lists every email as default, saves an edit, audits the key only, and resets", async () => {
    const { hm, admin } = await setup();
    const first = await listAutomaticEmails(hm);
    expect(first.map((i) => i.key)).toEqual([...AUTO_EMAIL_KEYS]);
    expect(first.every((i) => !i.custom)).toBe(true);

    const saved = await saveAutomaticEmail(hm, "interview_cancelled", { subject: "Cancelled: {role}", body: "Hi {first_name}, it's off.\n{page_line}" });
    expect(saved).toMatchObject({ ok: true, data: { warnings: [] } });
    expect((await listAutomaticEmails(admin)).find((i) => i.key === "interview_cancelled")).toMatchObject({ custom: true, subject: "Cancelled: {role}" });
    const tpl = await getDb().transaction((tx) => automaticTemplateTx(tx, "interview_cancelled"));
    expect(tpl).toEqual({ subject: "Cancelled: {role}", body: "Hi {first_name}, it's off.\n{page_line}" });
    expect(now.candidateCancelledEmail({ firstName: "Sam", roleTitle: "Cook", startsAt: START, note: null, schedulerFirstName: "A", via: "ics", base: null }, tpl)).toEqual({ subject: "Cancelled: Cook", body: "Hi Sam, it's off." });

    expect(await resetAutomaticEmail(hm, "interview_cancelled")).toMatchObject({ ok: true });
    expect(await getDb().select().from(automaticEmailTemplate).where(eq(automaticEmailTemplate.key, "interview_cancelled"))).toEqual([]);
    expect(await resetAutomaticEmail(hm, "interview_cancelled")).toMatchObject({ ok: true });

    const log = await events();
    expect(log.map((e) => [e.action, e.recordId, e.details])).toEqual([
      ["automatic_email.updated", "interview_cancelled", { key: "interview_cancelled" }],
      ["automatic_email.reset", "interview_cancelled", { key: "interview_cancelled" }],
    ]);
  });

  it("an unknown field refuses the save with a field error; a missing location only warns", async () => {
    const { hm } = await setup();
    const bad = await saveAutomaticEmail(hm, "interview_booked", { subject: "x", body: "Hi {nickname}" });
    expect(bad).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { body: "{nickname} isn't a field for this email. Use only the fields listed." } } });
    expect(await getDb().select().from(automaticEmailTemplate)).toEqual([]);
    const warned = await saveAutomaticEmail(hm, "interview_booked", { subject: "Booked", body: "Hi {first_name}, see you {interview_date}." });
    expect(warned).toMatchObject({ ok: true, data: { warnings: [AUTO_LOCATION_WARNING] } });
    expect(await saveAutomaticEmail(hm, "nope", { subject: "a", body: "b" })).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("only admins and hiring managers: an interviewer is refused and the refusal is recorded", async () => {
    const { chad, hm } = await setup();
    const refused = await saveAutomaticEmail(chad, "interview_cancelled", { subject: "a", body: "b" });
    expect(refused.ok).toBe(false);
    expect(await resetAutomaticEmail(chad, "interview_cancelled")).toMatchObject({ ok: false });
    await expect(listAutomaticEmails(chad)).rejects.toThrow();
    expect(await getDb().select().from(automaticEmailTemplate)).toEqual([]);
    expect((await events()).every((e) => e.outcome === "refused")).toBe(true);
    expect(await saveAutomaticEmail(hm, "interview_cancelled", { subject: "a", body: "b" })).toMatchObject({ ok: true });
  });
});
