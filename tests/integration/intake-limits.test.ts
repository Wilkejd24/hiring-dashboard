// Repeats and rate limits on the public form.

import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { updateRolePublic } from "@/data/access/roles";
import { saveSteps } from "@/data/access/steps";
import { applyKeys } from "@/data/hiring/intake-rate-limits";
import { application, intakeAttempt } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { auditEvents } from "./helpers";
import { enc, SAM, post, OK_BODY, counts, store, setup, applyAttempts, suiteHooks, setHuman } from "./intake-setup";

describe("story 4.1: apply for an open role", () => {
  suiteHooks();

  it("E04-REQ-10, 11: the same email for the same role again saves nothing new and answers the same", async () => {
    const { listed } = await setup();
    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    const before = await counts();
    const keys = store.keys();
    const again = await post(listed.id, { fields: { firstName: "Someone", lastName: "Else", email: SAM.email.toUpperCase() } });
    expect(again).toEqual({ status: 200, body: OK_BODY });
    expect(await counts()).toEqual(before);
    expect(store.keys()).toEqual(keys); // the repeat's stored file was deleted
    const [app] = await getDb().select().from(application);
    const repeated = (await auditEvents()).filter((e) => e.action === "application.apply_repeated");
    expect(repeated).toHaveLength(1);
    expect(repeated[0]).toMatchObject({ recordId: app.id, actorUserId: null, details: { roleId: listed.id, applicationId: app.id, actor: "public" } });
  });

  it("E04-REQ-12: a filled honeypot answers like success; a failed Turnstile check answers 400 to retry; neither saves anything", async () => {
    const { listed } = await setup();
    expect(await post(listed.id, { fields: { website: "http://spam.example" } })).toEqual({ status: 200, body: OK_BODY });
    setHuman("failed");
    const bot = await post(listed.id, { fields: { "cf-turnstile-response": "bad" } });
    expect(bot.status).toBe(400);
    expect(bot.body.error?.code).toBe("human_check_failed");
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
    const refused = (await auditEvents()).filter((e) => e.action === "intake.refused");
    expect(refused.map((e) => [e.outcome, e.details.reason, e.details.actor])).toEqual([
      ["refused", "honeypot", "public"],
      ["refused", "turnstile", "public"],
    ]);
    setHuman("passed");
    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    expect((await counts()).applications).toBe(1);
  });

  it("E04-REQ-13: the 11th application from one address in an hour saves nothing and answers the same", async () => {
    const { listed } = await setup();
    for (let i = 1; i <= 10; i++) {
      expect(await post(listed.id, { fields: { email: `person${i}@example.org` } })).toEqual({ status: 200, body: OK_BODY });
    }
    expect(await post(listed.id, { fields: { email: "person11@example.org" } })).toEqual({ status: 200, body: OK_BODY });
    expect((await counts()).applications).toBe(10);
    // Another address is not limited.
    expect(await post(listed.id, { fields: { email: "person12@example.org" } }, { "cf-connecting-ip": "198.51.100.4" })).toEqual({ status: 200, body: OK_BODY });
    expect((await counts()).applications).toBe(11);
    const refused = (await auditEvents()).filter((e) => e.action === "intake.refused");
    expect(refused.map((e) => e.details.reason)).toEqual(["rate_ip"]);

    // No address or email is stored in clear.
    const attempts = await getDb().select().from(intakeAttempt);
    expect(attempts.length).toBeGreaterThan(0);
    expect(JSON.stringify(attempts)).not.toMatch(/203\.0\.113|198\.51|example\.org/);
  });

  it("E04-REQ-13: the 4th application for one email and role in a day is refused", async () => {
    const { listed } = await setup();
    for (let i = 1; i <= 3; i++) {
      expect(await post(listed.id, {}, { "cf-connecting-ip": `198.51.100.${i}` })).toEqual({ status: 200, body: OK_BODY });
    }
    expect(await post(listed.id, {}, { "cf-connecting-ip": "198.51.100.9" })).toEqual({ status: 200, body: OK_BODY });
    const events = await auditEvents();
    expect(events.filter((e) => e.action === "application.apply_repeated")).toHaveLength(2);
    expect(events.filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual(["rate_email"]);
  });

  it("invalid submissions don't count toward the email limit: 3 invalid ones with one email do not block a valid 4th", async () => {
    const { listed } = await setup();
    for (let i = 0; i < 3; i++) {
      expect((await post(listed.id, { resume: { name: "Resume.txt", bytes: enc("x") } }, { "cf-connecting-ip": `198.51.100.${40 + i}` })).status).toBe(400);
    }
    expect(await post(listed.id, {}, { "cf-connecting-ip": "198.51.100.49" })).toEqual({ status: 200, body: OK_BODY });
    expect((await counts()).applications).toBe(1);
  });

  it("E04-REQ-13: storage failing on 3 valid submissions for one email and role uses no slot; the 4th valid one is saved", async () => {
    const { listed } = await setup();
    const put = store.put.bind(store);
    store.put = async () => {
      throw new Error("storage down");
    };
    for (let i = 0; i < 3; i++) {
      const answer = await post(listed.id, {}, { "cf-connecting-ip": `198.51.100.${60 + i}` });
      expect(answer.status).toBe(503);
      expect(answer.body.error?.code).toBe("storage_failed");
    }
    expect(await applyAttempts()).toBe(0);
    store.put = put;
    expect(await post(listed.id, {}, { "cf-connecting-ip": "198.51.100.69" })).toEqual({ status: 200, body: OK_BODY });
    expect((await counts()).applications).toBe(1);
    expect((await auditEvents()).filter((e) => e.action === "intake.refused")).toEqual([]);
  });

  it("E04-REQ-13: a form changed or a role closed inside the save, 3 times each, uses no slot; the valid one after is saved", async () => {
    const { hm, listed } = await setup();
    const put = store.put.bind(store);
    // The form gains a new required question while the files are being stored (after the check, before the save).
    for (let i = 0; i < 3; i++) {
      store.put = async (...args) => {
        await saveSteps(hm, listed.id, { candidateSteps: [], formQuestions: [{ id: uuidv7(), label: `Question ${i}`, help: "", required: true }] });
        return put(...args);
      };
      const answer = await post(listed.id, {}, { "cf-connecting-ip": `198.51.100.${70 + i}` });
      expect(answer.status).toBe(409);
      expect(answer.body.error?.code).toBe("form_changed");
    }
    store.put = put;
    expect((await saveSteps(hm, listed.id, { candidateSteps: [], formQuestions: [] })).ok).toBe(true);
    // The role stops taking applications while the files are being stored, then is turned back on.
    for (let i = 0; i < 3; i++) {
      store.put = async (...args) => {
        await updateRolePublic(hm, listed.id, { publicDescription: "Lead our youth.", takesApplications: false });
        return put(...args);
      };
      const answer = await post(listed.id, {}, { "cf-connecting-ip": `198.51.100.${80 + i}` });
      expect(answer.status).toBe(404);
      expect((await updateRolePublic(hm, listed.id, { publicDescription: "Lead our youth.", takesApplications: true })).ok).toBe(true);
    }
    store.put = put;
    expect(await applyAttempts()).toBe(0);
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
    expect(await post(listed.id, {}, { "cf-connecting-ip": "198.51.100.89" })).toEqual({ status: 200, body: OK_BODY });
    expect((await counts()).applications).toBe(1);
    expect((await auditEvents()).filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual([
      "invalid_input",
      "invalid_input",
      "invalid_input",
      "not_listed",
      "not_listed",
      "not_listed",
    ]);
  });

  it("E04-REQ-13: still limited: an application and 2 repeats for one email and role in a day, then a 4th saves nothing, answers the same, intake.refused rate_email", async () => {
    const { listed } = await setup();
    for (let i = 0; i < 3; i++) expect(await post(listed.id, {}, { "cf-connecting-ip": `198.51.100.${90 + i}` })).toEqual({ status: 200, body: OK_BODY });
    // One application and two repeats: each counted once per key.
    expect(await applyAttempts()).toBe(6);
    expect(await post(listed.id, {}, { "cf-connecting-ip": "198.51.100.99" })).toEqual({ status: 200, body: OK_BODY });
    expect(await applyAttempts()).toBe(6);
    expect((await counts()).applications).toBe(1);
    expect(store.keys()).toHaveLength(1);
    const events = await auditEvents();
    expect(events.filter((e) => e.action === "application.apply_repeated")).toHaveLength(2);
    expect(events.filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual(["rate_email"]);
  });

  it("E04-REQ-13: the limit reached while the files are stored is refused inside the save: same answer, nothing saved, files deleted, no attempt counted", async () => {
    const { listed } = await setup();
    const keys = await applyKeys("203.0.113.7", SAM.email, listed.id);
    const put = store.put.bind(store);
    store.put = async (...args) => {
      // Three other submissions for this email and role are counted while this one's files are being stored.
      await getDb()
        .insert(intakeAttempt)
        .values([0, 1, 2].map(() => ({ id: uuidv7(), kind: "apply" as const, keyHash: keys.emailRole!, createdAt: new Date() })));
      return put(...args);
    };
    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
    expect(await applyAttempts()).toBe(3);
    expect((await auditEvents()).filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual(["rate_email"]);
  });

  it("E04-REQ-13: a repeat counts its address and its email-and-role key exactly once each", async () => {
    const { listed } = await setup();
    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    expect((await auditEvents()).filter((e) => e.action === "application.apply_repeated")).toHaveLength(1);
    const keys = await applyKeys("203.0.113.7", SAM.email, listed.id);
    const rows = (await getDb().select().from(intakeAttempt)).filter((a) => a.kind === "apply");
    expect(rows.filter((r) => r.keyHash === keys.address)).toHaveLength(2);
    expect(rows.filter((r) => r.keyHash === keys.emailRole)).toHaveLength(2);
  });

  it("past 20 refusals from one address in an hour, refusals still answer the same but write no more audit rows", async () => {
    const { listed } = await setup();
    for (let i = 0; i < 21; i++) {
      expect(await post(listed.id, { fields: { website: "spam" } })).toEqual({ status: 200, body: OK_BODY });
    }
    expect((await auditEvents()).filter((e) => e.action === "intake.refused")).toHaveLength(20);
    // Another address is still recorded.
    await post(listed.id, { fields: { website: "spam" } }, { "cf-connecting-ip": "198.51.100.77" });
    expect((await auditEvents()).filter((e) => e.action === "intake.refused")).toHaveLength(21);
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
  });
});
