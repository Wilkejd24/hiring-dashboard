// Templates themselves: who may, the starter, names and records.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  isAccessRefused,
  access,
  can,
  settingsFor,
  model,
  companyFile,
  onboardingTemplate,
  getDb,
  accessFor,
  nonIdDetails,
  ENUMS,
  PDF,
  setup,
  TASK,
  templateEvents,
  tasksOf,
  newTemplate,
  suiteHooks,
} from "./onboarding-templates-setup";

describe("onboarding templates", () => {
  suiteHooks();

  it("E08-REQ-14: the hiring manager and admin hold onboarding.manage; an interviewer does not and sees no tab", async () => {
    for (const [role, manages] of [["hiring_manager", true], ["admin", true], ["interviewer", false]] as const) {
      expect(can(accessFor(role), "onboarding.manage"), role).toBe(manages);
      expect(settingsFor(accessFor(role)).some((t) => t.group === "onboarding"), role).toBe(manages);
    }
  });

  it("E08-REQ-14, 54: an interviewer is refused every call and each refusal is recorded", async () => {
    const { hm, chad } = await setup();
    const id = await newTemplate(hm);
    const task = await access.addOnboardingTask(hm, id, TASK);
    if (!task.ok) throw new Error("setup");
    const before = (await templateEvents()).length;

    const reads = [() => access.listOnboardingTemplates(chad), () => access.getOnboardingTemplate(chad, id), () => access.listAssignableUsers(chad), () => access.listActiveOnboardingTemplates(chad)];
    for (const read of reads) await read().then(() => expect.unreachable(), (e) => expect(isAccessRefused(e)).toBe(true));

    const writes = [
      await access.createOnboardingTemplate(chad, { name: "Mine" }),
      await access.renameOnboardingTemplate(chad, id, "Renamed"),
      await access.retireOnboardingTemplate(chad, id),
      await access.restoreOnboardingTemplate(chad, id),
      await access.addOnboardingTask(chad, id, TASK),
      await access.updateOnboardingTask(chad, task.data.taskId, TASK),
      await access.removeOnboardingTask(chad, task.data.taskId),
      await access.moveOnboardingTask(chad, task.data.taskId, "up"),
      await access.addCompanyFile(chad, { name: "Handbook.pdf", bytes: PDF }),
    ];
    for (const w of writes) expect(w).toMatchObject({ ok: false, error: { code: "forbidden" } });

    const refused = (await templateEvents()).slice(before);
    expect(refused).toHaveLength(reads.length + writes.length);
    expect(refused.every((e) => e.outcome === "refused" && e.actorUserId === chad.userId)).toBe(true);
    expect(await getDb().select().from(companyFile)).toHaveLength(0);
    expect((await access.listOnboardingTemplates(hm)).find((t) => t.id === id)?.name).toBe("Youth staff");
  });

  it("E08-REQ-20: a fresh database has the starter template with its 10 tasks", async () => {
    const { hm } = await setup();
    const list = await access.listOnboardingTemplates(hm);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: model.STARTER_TEMPLATE_ID, name: "New staff member", taskCount: 10, needsFileCount: 2, retiredAt: null });
    const detail = await access.getOnboardingTemplate(hm, model.STARTER_TEMPLATE_ID);
    expect(detail?.tasks.map((t) => [t.title, t.assigneeKind, t.hireTaskKind, t.dueDay, t.onlyIfMinors])).toEqual([
      ["Send the welcome", "hiring_manager", null, -14, false],
      ["Prepare the workspace and keys", "hiring_manager", null, -3, false],
      ["Church email account", "hiring_manager", null, -3, false],
      ["Staff handbook acknowledged", "new_hire", "acknowledge", -3, false],
      ["Emergency contact", "new_hire", "details", -3, false],
      ["Child-safety policy acknowledged", "new_hire", "acknowledge", -3, true],
      ["First-day welcome", "hiring_manager", null, 0, false],
      ["30-day check-in", "hiring_manager", null, 30, false],
      ["60-day check-in", "hiring_manager", null, 60, false],
      ["90-day check-in", "hiring_manager", null, 90, false],
    ]);
  });

  it("E08-REQ-20: the migration's seed is the starter in the model (a database that ran only the migrations)", async () => {
    const sqlText = readFileSync(path.resolve(__dirname, "../../db/migrations/0029_onboarding_templates.sql"), "utf8");
    expect(sqlText).toContain(`'${model.STARTER_TEMPLATE_ID}', '${model.STARTER_TEMPLATE_NAME}'`);
    // 0029 seeded the first eight; 0076 adds the later check-ins (tests/integration/check-ins.test.ts).
    for (const [i, t] of model.STARTER_TASKS.slice(0, 8).entries()) {
      const kind = t.hireTaskKind ? `'${t.hireTaskKind}'` : "NULL";
      const title = t.title.replace(/'/g, "''");
      expect(sqlText).toContain(`('${t.id}', '${model.STARTER_TEMPLATE_ID}', ${i + 1}, '${title}', '${t.assigneeKind}', ${kind}, ${t.dueDay}, ${t.onlyIfMinors})`);
    }
  });

  it("E08-REQ-15: create, rename, retire and restore; each writes one event of ids and enums", async () => {
    const { hm } = await setup();
    const id = await newTemplate(hm, "Youth staff");
    expect((await access.listOnboardingTemplates(hm)).map((t) => t.name)).toEqual(["New staff member", "Youth staff"]);

    const before = (await access.listOnboardingTemplates(hm)).find((t) => t.id === id)!;
    const renamed = await access.renameOnboardingTemplate(hm, id, "  Children's staff  ", before.updatedAt.toISOString());
    expect(renamed.ok).toBe(true);
    expect((await access.getOnboardingTemplate(hm, id))?.name).toBe("Children's staff");
    // The same name again: ok, no event.
    const eventsAfterRename = (await templateEvents()).length;
    expect(await access.renameOnboardingTemplate(hm, id, "Children's staff")).toMatchObject({ ok: true });
    expect((await templateEvents()).length).toBe(eventsAfterRename);

    expect(await access.retireOnboardingTemplate(hm, id)).toMatchObject({ ok: true });
    expect((await access.listOnboardingTemplates(hm)).map((t) => [t.name, t.retiredAt !== null])).toEqual([["New staff member", false], ["Children's staff", true]]);
    expect(await access.restoreOnboardingTemplate(hm, id)).toMatchObject({ ok: true });
    expect((await access.listOnboardingTemplates(hm)).every((t) => t.retiredAt === null)).toBe(true);

    const events = (await templateEvents()).filter((e) => e.outcome === "allowed");
    expect(events.map((e) => e.action)).toEqual(["onboarding.template.created", "onboarding.template.updated", "onboarding.template.retired", "onboarding.template.restored"]);
    for (const e of events) {
      expect(e.recordType).toBe("onboarding_template");
      expect(nonIdDetails(e.details as Record<string, unknown>, ENUMS)).toEqual([]);
      expect(JSON.stringify(e.details)).not.toContain("Children");
    }
  });

  it("E08-REQ-15: names are 1–120 characters on one line and unique whatever the case, retired ones included", async () => {
    const { hm } = await setup();
    expect(await access.createOnboardingTemplate(hm, { name: "   " })).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { name: "Enter a name." } } });
    expect(await access.createOnboardingTemplate(hm, { name: "x".repeat(121) })).toMatchObject({ ok: false, error: { fields: { name: expect.stringContaining("120") } } });
    expect(await access.createOnboardingTemplate(hm, { name: "A\nB" })).toMatchObject({ ok: false, error: { fields: { name: "Keep the name on one line." } } });
    expect(await access.createOnboardingTemplate(hm, { name: "x".repeat(120) })).toMatchObject({ ok: true });
    expect(await access.createOnboardingTemplate(hm, { name: "NEW STAFF MEMBER" })).toMatchObject({ ok: false, error: { fields: { name: "A template with this name already exists." } } });
    const id = await newTemplate(hm, "Seasonal");
    await access.retireOnboardingTemplate(hm, id);
    expect(await access.createOnboardingTemplate(hm, { name: "seasonal" })).toMatchObject({ ok: false, error: { fields: { name: "A template with this name already exists." } } });
    expect(await access.renameOnboardingTemplate(hm, id, "new staff member")).toMatchObject({ ok: false });
  });

  it("two editors: a rename, retire or restore from an older copy is refused", async () => {
    const { hm } = await setup();
    const id = await newTemplate(hm);
    const opened = (await access.listOnboardingTemplates(hm)).find((t) => t.id === id)!.updatedAt.toISOString();
    expect(await access.retireOnboardingTemplate(hm, id, opened)).toMatchObject({ ok: true });
    for (const result of [await access.renameOnboardingTemplate(hm, id, "Other", opened), await access.restoreOnboardingTemplate(hm, id, opened)]) {
      expect(result).toMatchObject({ ok: false, error: { code: "invalid_input", message: model.TEMPLATE_CHANGED } });
    }
  });

  it("E08-REQ-21: a retired template is not offered when starting onboarding; copies are unchanged; restore offers it again", async () => {
    const { hm } = await setup();
    const id = await newTemplate(hm, "Seasonal");
    await access.addOnboardingTask(hm, id, TASK);
    expect((await access.listActiveOnboardingTemplates(hm)).map((t) => t.name)).toEqual(["New staff member", "Seasonal"]);
    // A copy made now (what story 8.4 does at start) is a separate set of rows.
    const snapshot = (await tasksOf(id)).map((t) => ({ title: t.title, dueDay: t.dueDay }));
    await access.retireOnboardingTemplate(hm, id);
    expect((await access.listActiveOnboardingTemplates(hm)).map((t) => t.name)).toEqual(["New staff member"]);
    expect((await tasksOf(id)).map((t) => ({ title: t.title, dueDay: t.dueDay }))).toEqual(snapshot);
    await access.restoreOnboardingTemplate(hm, id);
    expect((await access.listActiveOnboardingTemplates(hm)).map((t) => t.name)).toEqual(["New staff member", "Seasonal"]);
    expect((await getDb().select().from(onboardingTemplate).where(eq(onboardingTemplate.id, id)))[0].retiredAt).toBeNull();
  });

  it("E08-REQ-54, INV-9: every event holds ids, enums and counts only, never a name, title, details or file name", async () => {
    const { hm, staffId } = await setup();
    const id = await newTemplate(hm, "Secret template name");
    const file = await access.addCompanyFile(hm, { name: "Private handbook.pdf", bytes: PDF });
    if (!file.ok) throw new Error("setup");
    const t = await access.addOnboardingTask(hm, id, { ...TASK, title: "Secret task title", details: "Secret details", assigneeKind: "user", assigneeUserId: staffId });
    if (!t.ok) throw new Error("setup");
    await access.updateOnboardingTask(hm, t.data.taskId, { ...TASK, title: "Secret task title 2" });
    await access.moveOnboardingTask(hm, t.data.taskId, "down");
    await access.renameOnboardingTemplate(hm, id, "Secret renamed");
    await access.retireOnboardingTemplate(hm, id);
    await access.restoreOnboardingTemplate(hm, id);
    await access.removeOnboardingTask(hm, t.data.taskId);
    const events = await templateEvents();
    expect(events.length).toBeGreaterThanOrEqual(8);
    const text = JSON.stringify(events);
    for (const secret of ["Secret", "Private handbook", "justin@example.org", "Pat Staff"]) expect(text).not.toContain(secret);
    for (const e of events) expect(nonIdDetails((e.details ?? {}) as Record<string, unknown>, ENUMS)).toEqual([]);
  });

  it("E08-REQ-58: no starter text or label names a vendor or a real person", () => {
    const copy = [
      ...Object.values(model.ASSIGNEE_LABELS),
      ...Object.values(model.HIRE_TASK_KIND_LABELS),
      ...Object.values(model.HIRE_TASK_KIND_HINTS),
      model.STARTER_TEMPLATE_NAME,
      ...model.STARTER_TASKS.map((t) => t.title),
    ].join(" ");
    expect(copy).not.toMatch(/resend|cloudflare|neon|google|microsoft|planning center|bamboo|justin|wilke/i);
  });

  it("due-day labels read in plain words", () => {
    expect([-14, -1, 0, 1, 30].map(model.dueDayLabel)).toEqual([
      "14 days before the start date",
      "1 day before the start date",
      "On the start date",
      "1 day after the start date",
      "30 days after the start date",
    ]);
  });
});
