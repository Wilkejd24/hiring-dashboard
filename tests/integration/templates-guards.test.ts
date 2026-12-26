// Racing saves, limits and who may.

import { asc } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  isAccessRefused,
  createTemplate,
  listAllTemplates,
  restoreTemplate,
  retireTemplate,
  updateTemplate,
  messageTemplate,
  STARTER_TEMPLATES,
  getDb,
  actorFor,
  addUser,
  auditEvents,
  nonIdDetails,
  NEXT_STEP,
  ENUMS,
  DUPLICATE,
  INVITE,
  setup,
  templateEvents,
  row,
  nextStepInput,
  raceUncommittedName,
  suiteHooks,
} from "./templates-setup";

describe("templates", () => {
  suiteHooks();

  it("E05-REQ-23: a new template racing another save of the same name waits on the unique index and gets the same refusal", async () => {
    const { hm } = await setup();
    expect(await raceUncommittedName("interview INVITE", () => createTemplate(hm, INVITE))).toEqual({
      ok: false,
      error: { code: "invalid_input", message: DUPLICATE, fields: { name: DUPLICATE } },
    });
    expect(await getDb().select().from(messageTemplate)).toHaveLength(STARTER_TEMPLATES.length + 1);
    expect(await templateEvents()).toEqual([]);
  });

  it("E05-REQ-23: a rename racing another save of the same name waits on the unique index and gets the same refusal", async () => {
    const { hm } = await setup();
    expect(await raceUncommittedName("Interview Invite", () => updateTemplate(hm, NEXT_STEP.id, nextStepInput({ name: "Interview invite" })))).toEqual({
      ok: false,
      error: { code: "invalid_input", message: DUPLICATE, fields: { name: DUPLICATE } },
    });
    expect((await row(NEXT_STEP.id)).name).toBe("Next step");
    expect(await templateEvents()).toEqual([]);
  });

  it("two editors: a save, retire or restore carrying an older updatedAt is refused; the current one is saved", async () => {
    const { hm } = await setup();
    const opened = (await row(NEXT_STEP.id)).updatedAt.toISOString();
    const first = await updateTemplate(hm, NEXT_STEP.id, nextStepInput({ body: "First editor's text" }), opened);
    expect(first).toMatchObject({ ok: true, data: { body: "First editor's text" } });
    if (!first.ok) return;

    const CHANGED = { ok: false, error: { code: "invalid_input", message: "This template changed since you opened it. Reload the page." } };
    const second = await updateTemplate(hm, NEXT_STEP.id, nextStepInput({ body: "Second editor's text" }), opened);
    expect(second).toEqual(CHANGED);
    expect(await retireTemplate(hm, NEXT_STEP.id, opened)).toEqual(CHANGED);
    expect(await restoreTemplate(hm, NEXT_STEP.id, opened)).toEqual(CHANGED);
    expect(await row(NEXT_STEP.id)).toMatchObject({ body: "First editor's text", retiredAt: null });

    const current = first.data.updatedAt.toISOString();
    const retired = await retireTemplate(hm, NEXT_STEP.id, current);
    expect(retired).toMatchObject({ ok: true, data: { retiredAt: expect.any(Date) } });
    if (!retired.ok) return;
    expect(await restoreTemplate(hm, NEXT_STEP.id, current)).toEqual(CHANGED);
    expect(await restoreTemplate(hm, NEXT_STEP.id, retired.data.updatedAt.toISOString())).toMatchObject({ ok: true, data: { retiredAt: null } });
    expect((await templateEvents()).map((e) => e.action)).toEqual(["message_template.updated", "message_template.retired", "message_template.restored"]);
  });

  it("limits: name 1-80, subject 1-200 on one line, body 1-10,000; kind update or decision", async () => {
    const { hm } = await setup();
    const fieldsOf = async (input: Record<string, unknown>) => {
      const result = await createTemplate(hm, input);
      return result.ok ? null : result.error.fields;
    };
    expect(await fieldsOf({ ...INVITE, name: " ", subject: "", body: "" })).toEqual({ name: "Enter a name.", subject: "Enter a subject.", body: "Write the message." });
    expect(await fieldsOf({ ...INVITE, name: "n".repeat(81), subject: "s".repeat(201), body: "b".repeat(10_001) })).toEqual({
      name: "Keep the name to 80 characters or fewer.",
      subject: "Keep the subject to 200 characters or fewer.",
      body: "Keep the message to 10,000 characters or fewer.",
    });
    expect(await fieldsOf({ ...INVITE, name: "Two\nlines", subject: "Two\nlines", kind: "acknowledgment" })).toEqual({
      name: "Keep the name on one line.",
      subject: "Keep the subject on one line.",
      kind: "Choose update or decision.",
    });
    expect(await createTemplate(hm, { ...INVITE, name: "n".repeat(80), subject: "s".repeat(200), body: "b".repeat(10_000) })).toMatchObject({ ok: true });
  });

  it("unknown or malformed ids are not_found", async () => {
    const { hm } = await setup();
    const unknown = "0193c000-0000-7000-8000-0000000000ff";
    for (const id of [unknown, "not-a-uuid"]) {
      expect(await updateTemplate(hm, id, INVITE)).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(await retireTemplate(hm, id)).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(await restoreTemplate(hm, id)).toMatchObject({ ok: false, error: { code: "not_found" } });
    }
    expect(await templateEvents()).toEqual([]);
  });

  it("E05-REQ-40, INV-9: an interviewer is refused the list and every change (recorded); nothing changes", async () => {
    const { chad } = await setup();
    await expect(listAllTemplates(chad)).rejects.toSatisfy(isAccessRefused);
    expect(await createTemplate(chad, INVITE)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    // Refused before validation, so invalid input is recorded as refused too.
    expect(await updateTemplate(chad, NEXT_STEP.id, { name: "" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await retireTemplate(chad, NEXT_STEP.id)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await restoreTemplate(chad, NEXT_STEP.id)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await listAllTemplates(null).catch((e) => isAccessRefused(e))).toBe(true);

    const refused = (await auditEvents()).filter((e) => e.outcome === "refused");
    expect(refused.map((e) => [e.action, e.actorUserId, e.recordType, e.recordId, e.details])).toEqual([
      ["message_template.listed", chad.userId, "message_template", null, { permission: "message.send" }],
      ["message_template.created", chad.userId, "message_template", null, { permission: "message.send" }],
      ["message_template.updated", chad.userId, "message_template", NEXT_STEP.id, { permission: "message.send" }],
      ["message_template.retired", chad.userId, "message_template", NEXT_STEP.id, { permission: "message.send" }],
      ["message_template.restored", chad.userId, "message_template", NEXT_STEP.id, { permission: "message.send" }],
      ["message_template.listed", null, "message_template", null, { permission: "message.send" }],
    ]);
    expect((await auditEvents()).filter((e) => e.action.startsWith("message_template.") && e.outcome === "allowed")).toEqual([]);
    const rows = await getDb().select().from(messageTemplate).orderBy(asc(messageTemplate.id));
    expect(rows.map((r) => [r.id, r.name, r.body, r.retiredAt])).toEqual(
      [...STARTER_TEMPLATES].sort((a, b) => a.id.localeCompare(b.id)).map((t) => [t.id, t.name, t.body, null]),
    );
  });

  it("an admin keeps templates too; listing records no allowed event; no event details hold text", async () => {
    await setup();
    const admin = actorFor(await addUser({ email: "ada@example.org", name: "Ada Admin", appRole: "admin" }));
    expect((await listAllTemplates(admin)).length).toBe(STARTER_TEMPLATES.length);
    const created = await createTemplate(admin, INVITE);
    if (!created.ok) throw new Error("create failed");
    await updateTemplate(admin, created.data.id, { ...INVITE, subject: "Interview: {role title}" });
    await retireTemplate(admin, created.data.id);
    await restoreTemplate(admin, created.data.id);
    const events = await templateEvents();
    expect(events.map((e) => e.action)).toEqual([
      "message_template.created",
      "message_template.updated",
      "message_template.retired",
      "message_template.restored",
    ]);
    for (const e of events) {
      expect(nonIdDetails(e.details, ENUMS)).toEqual([]);
      expect(JSON.stringify(e.details)).not.toMatch(/Interview|interview|first name|role title/);
    }
  });
});
