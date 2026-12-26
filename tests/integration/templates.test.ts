import { asc, eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it } from "vitest";

/**
 * Story 5.2 (E05-REQ-18..23, 40, INV-9): keep the message templates. Email
 * goes to the capture transport; tests never reach Resend.
 */

const { isAccessRefused } = await import("@/data/access");
const {
  createTemplate,
  draftMessage,
  listAllTemplates,
  listMessageTemplates,
  listMessages,
  restoreTemplate,
  retireTemplate,
  sendMessage,
  updateTemplate,
} = await import("@/data/access/messages");
const { messageTemplate } = await import("@/data/comms/schema");
const { STARTER_TEMPLATES } = await import("@/data/comms/starter-templates");
const { unknownFillIns } = await import("@/data/comms/fill-ins");
const { templateFieldErrors } = await import("@/data/comms/template-schema");
const { getDb } = await import("@/data/platform/db");
const { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, ownerDb, resetDatabase } = await import("./helpers");

const NEXT_STEP = STARTER_TEMPLATES.find((t) => t.name === "Next step")!;
const ENUMS = new Set(["update", "decision", "message.send"]);
const DUPLICATE = "A template with this name already exists.";

const INVITE = {
  name: "Interview invite",
  kind: "update",
  subject: "An interview for {role title}",
  body: "Hi {first name},\n\nWe'd like to invite you to an interview.\n\n{sender name}",
};

async function setup() {
  const hm = actorFor(await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, chad, role, sam };
}

const templateEvents = async () => (await auditEvents()).filter((e) => e.action.startsWith("message_template."));
const row = async (id: string) => (await getDb().select().from(messageTemplate).where(eq(messageTemplate.id, id)))[0];
const nextStepInput = (changes: Partial<typeof INVITE> = {}) => ({ name: NEXT_STEP.name, kind: NEXT_STEP.kind, subject: NEXT_STEP.subject, body: NEXT_STEP.body, ...changes });

describe("templates", () => {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
  });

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

  /**
   * Runs `save` while another transaction holds an uncommitted template named
   * `name`: the check can't see it, so the save's write waits on the unique
   * index. Commits only once that wait shows in pg_locks (a lock not granted).
   */
  async function raceUncommittedName<T>(name: string, save: () => Promise<T>): Promise<T> {
    let racing: Promise<T> | undefined;
    await ownerDb().transaction(async (tx) => {
      await tx.insert(messageTemplate).values({ id: uuidv7(), name, kind: "update", subject: "S", body: "B" });
      racing = save();
      await expect
        .poll(
          async () => {
            const result = await ownerDb().execute(
              sql`SELECT count(*)::int AS waiting FROM pg_locks WHERE NOT granted`,
            );
            return (result.rows[0] as { waiting: number }).waiting;
          },
          { timeout: 10_000, interval: 20 },
        )
        .toBeGreaterThan(0);
    });
    return racing!;
  }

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
