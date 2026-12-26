// Adding, editing, retiring and naming templates.

import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import {
  createTemplate,
  draftMessage,
  listAllTemplates,
  listMessageTemplates,
  listMessages,
  restoreTemplate,
  retireTemplate,
  sendMessage,
  updateTemplate,
  messageTemplate,
  STARTER_TEMPLATES,
  unknownFillIns,
  templateFieldErrors,
  getDb,
  NEXT_STEP,
  DUPLICATE,
  INVITE,
  setup,
  templateEvents,
  row,
  nextStepInput,
  suiteHooks,
} from "./templates-setup";

describe("templates", () => {
  suiteHooks();

  it("E05-REQ-18, INV-9: a new template is saved, offered in Send message and drafted; its event holds the kind only", async () => {
    const { hm, sam } = await setup();
    const created = await createTemplate(hm, INVITE);
    expect(created).toMatchObject({ ok: true, data: { name: "Interview invite", kind: "update", retiredAt: null } });
    if (!created.ok) return;
    const id = created.data.id;
    expect(await row(id)).toMatchObject({ name: INVITE.name, subject: INVITE.subject, body: INVITE.body, createdBy: hm.userId, updatedBy: hm.userId, retiredAt: null });

    expect((await listMessageTemplates(hm)).map((t) => t.name)).toContain("Interview invite");
    const draft = await draftMessage(hm, sam, id);
    expect(draft).toMatchObject({ ok: true, data: { kind: "update", subject: "An interview for Youth Pastor", body: "Hi Sam,\n\nWe'd like to invite you to an interview.\n\nJustin Wilke" } });

    const events = await templateEvents();
    expect(events.map((e) => [e.action, e.outcome, e.actorUserId, e.recordType, e.recordId])).toEqual([
      ["message_template.created", "allowed", hm.userId, "message_template", id],
    ]);
    expect(events[0].details).toEqual({ kind: "update" });
  });

  it("E05-REQ-18, 20: an edit is saved and the next draft uses it; the same values save with no event; a sent message keeps its text", async () => {
    const { hm, sam } = await setup();
    const before = await draftMessage(hm, sam, NEXT_STEP.id);
    if (!before.ok) throw new Error("draft failed");
    const sent = await sendMessage(hm, sam, { messageId: uuidv7(), templateId: NEXT_STEP.id, kind: "update", subject: before.data.subject, body: before.data.body });
    expect(sent).toMatchObject({ ok: true, data: { status: "sent" } });

    const newBody = "Hi {first name},\n\nThe next step is a call with our team.\n\n{sender name}";
    const updated = await updateTemplate(hm, NEXT_STEP.id, nextStepInput({ body: newBody, kind: "decision" }));
    expect(updated).toMatchObject({ ok: true, data: { id: NEXT_STEP.id, body: newBody, kind: "decision" } });
    expect(await row(NEXT_STEP.id)).toMatchObject({ body: newBody, updatedBy: hm.userId });

    const after = await draftMessage(hm, sam, NEXT_STEP.id);
    expect(after).toMatchObject({ ok: true, data: { kind: "decision", body: "Hi Sam,\n\nThe next step is a call with our team.\n\nJustin Wilke" } });

    // Same values (after trimming): ok, unchanged, no second event.
    expect(await updateTemplate(hm, NEXT_STEP.id, nextStepInput({ body: `  ${newBody}\n`, kind: "decision" }))).toMatchObject({ ok: true, data: { body: newBody } });
    const events = await templateEvents();
    expect(events.map((e) => [e.action, e.recordId, e.details])).toEqual([["message_template.updated", NEXT_STEP.id, { kind: "decision" }]]);

    // The sent message keeps its stored text.
    const [message] = await listMessages(hm, sam);
    expect(message.body).toBe(before.data.body);
  });

  it("E05-REQ-19, 20: a retired template is not offered or drafted or sent; restore offers it again; sent messages unchanged; no delete", async () => {
    const { hm, sam } = await setup();
    const draft = await draftMessage(hm, sam, NEXT_STEP.id);
    if (!draft.ok) throw new Error("draft failed");
    await sendMessage(hm, sam, { messageId: uuidv7(), templateId: NEXT_STEP.id, kind: "update", subject: draft.data.subject, body: draft.data.body });

    expect(await retireTemplate(hm, NEXT_STEP.id)).toMatchObject({ ok: true, data: { id: NEXT_STEP.id, retiredAt: expect.any(Date) } });
    expect((await listMessageTemplates(hm)).map((t) => t.id)).not.toContain(NEXT_STEP.id);
    expect(await draftMessage(hm, sam, NEXT_STEP.id)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await sendMessage(hm, sam, { messageId: uuidv7(), templateId: NEXT_STEP.id, kind: "update", subject: "Hi", body: "Hello" })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    // Active first, then retired.
    const all = await listAllTemplates(hm);
    expect(all.map((t) => [t.name, t.retiredAt !== null])).toEqual([
      ["Application update", false],
      ["Not moving forward", false],
      ["Position filled", false],
      ["Welcome aboard", false],
      ["Welcome", false],
      ["Welcome reminder", false],
      ["Next step", true],
    ]);
    // Retiring again changes nothing and records nothing.
    expect(await retireTemplate(hm, NEXT_STEP.id)).toMatchObject({ ok: true });

    expect(await restoreTemplate(hm, NEXT_STEP.id)).toMatchObject({ ok: true, data: { retiredAt: null } });
    expect((await listMessageTemplates(hm)).map((t) => t.id)).toContain(NEXT_STEP.id);
    expect(await draftMessage(hm, sam, NEXT_STEP.id)).toMatchObject({ ok: true });
    expect(await restoreTemplate(hm, NEXT_STEP.id)).toMatchObject({ ok: true });

    const events = await templateEvents();
    expect(events.map((e) => [e.action, e.recordId, e.details])).toEqual([
      ["message_template.retired", NEXT_STEP.id, { kind: "update" }],
      ["message_template.restored", NEXT_STEP.id, { kind: "update" }],
    ]);
    const [message] = await listMessages(hm, sam);
    expect(message).toMatchObject({ subject: draft.data.subject, body: draft.data.body, status: "sent" });
    expect(await getDb().select().from(messageTemplate)).toHaveLength(STARTER_TEMPLATES.length);
  });

  it("E05-REQ-22: an unknown fill-in is refused by name, in the subject or the body; nothing saved", async () => {
    const { hm } = await setup();
    const body = await createTemplate(hm, { ...INVITE, body: "Hi {nickname}, see you {first name}." });
    expect(body).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { body: "{nickname} isn't a fill-in. Use only the fill-ins listed." } } });
    const subject = await createTemplate(hm, { ...INVITE, subject: "For {First name} and {role}" });
    expect(subject).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { subject: "{First name}, {role} aren't fill-ins. Use only the fill-ins listed." } } });
    expect(await updateTemplate(hm, NEXT_STEP.id, nextStepInput({ body: "Hi {nickname}" }))).toMatchObject({
      ok: false,
      error: { code: "invalid_input", fields: { body: expect.stringContaining("{nickname}") } },
    });
    expect(await getDb().select().from(messageTemplate)).toHaveLength(STARTER_TEMPLATES.length);
    expect((await row(NEXT_STEP.id)).body).toBe(NEXT_STEP.body);
    expect(await templateEvents()).toEqual([]);
    // The pure helpers the form uses.
    expect(unknownFillIns("{first name} {full name} {role title} {sender name} {nickname} {nickname}")).toEqual(["{nickname}"]);
    expect(templateFieldErrors({ ...INVITE, body: "{x}" })).toEqual({ body: "{x} isn't a fill-in. Use only the fill-ins listed." });
    expect(templateFieldErrors(INVITE)).toBeNull();
  });

  it("E05-REQ-23: a name another template has, whatever its case (retired ones too), is refused; renaming itself is fine", async () => {
    const { hm } = await setup();
    expect(await createTemplate(hm, { ...INVITE, name: "next step" })).toEqual({
      ok: false,
      error: { code: "invalid_input", message: DUPLICATE, fields: { name: DUPLICATE } },
    });
    const app = STARTER_TEMPLATES.find((t) => t.name === "Application update")!;
    expect(await updateTemplate(hm, app.id, { name: "  NEXT STEP ", kind: app.kind, subject: app.subject, body: app.body })).toMatchObject({
      ok: false,
      error: { code: "invalid_input", message: DUPLICATE, fields: { name: DUPLICATE } },
    });
    await retireTemplate(hm, NEXT_STEP.id);
    expect(await createTemplate(hm, { ...INVITE, name: "Next Step" })).toMatchObject({ ok: false, error: { message: DUPLICATE } });
    expect(await updateTemplate(hm, NEXT_STEP.id, nextStepInput({ name: "Next Step" }))).toMatchObject({ ok: true, data: { name: "Next Step" } });
  });
});
