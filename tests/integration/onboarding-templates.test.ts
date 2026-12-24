import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Epic 8, story 8.3 (E08-REQ-14..21, 54, 58, INV-9): the onboarding checklist
 * templates under Settings → Onboarding.
 */

const { isAccessRefused } = await import("@/src/access");
const access = await import("@/src/access/onboarding-templates");
const { can, ROLE_PERMISSIONS } = await import("@/src/identity/permissions");
const { settingsTabsFor } = await import("@/app/(staff)/settings/tabs");
const model = await import("@/src/hiring/onboarding-template-model");
const { companyFile, onboardingTemplate, onboardingTemplateTask } = await import("@/src/hiring/schema");
const { getDb } = await import("@/src/platform/db");
const { memoryFileStore, setFileStoreForTests } = await import("@/src/platform/files");
const { actorFor, addUser, auditEvents, nonIdDetails, ownerDb, resetDatabase } = await import("./helpers");

const ENUMS = new Set(["onboarding.manage", "renamed", "retired", "restored", "task_added", "task_updated", "task_removed", "task_moved", "application/pdf"]);
const enc = (s: string) => new TextEncoder().encode(s);
const PDF = enc("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");

async function setup() {
  const hm = actorFor(await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "ada@example.org", name: "Ada Admin", appRole: "admin" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const staffRow = await addUser({ email: "pat@example.org", name: "Pat Staff", appRole: "interviewer" });
  return { hm, admin, chad, staffId: staffRow.id };
}

const TASK = { title: "Order a name badge", details: "From the office.", assigneeKind: "hiring_manager", dueDay: -5, onlyIfMinors: false };
const templateEvents = async () => (await auditEvents()).filter((e) => e.action.startsWith("onboarding."));
const tasksOf = async (templateId: string) => (await getDb().select().from(onboardingTemplateTask).where(eq(onboardingTemplateTask.templateId, templateId))).sort(model.compareTemplateTasks);

async function newTemplate(hm: Awaited<ReturnType<typeof setup>>["hm"], name = "Youth staff") {
  const created = await access.createOnboardingTemplate(hm, { name });
  if (!created.ok) throw new Error(JSON.stringify(created));
  return created.data.id;
}

describe("onboarding templates", () => {
  beforeEach(async () => {
    await resetDatabase();
    setFileStoreForTests(memoryFileStore());
  });

  it("E08-REQ-14: the hiring manager and admin hold onboarding.manage; an interviewer does not and sees no tab", async () => {
    expect(ROLE_PERMISSIONS.hiring_manager).toContain("onboarding.manage");
    expect(ROLE_PERMISSIONS.admin).toContain("onboarding.manage");
    expect(can("interviewer", "onboarding.manage")).toBe(false);
    expect(settingsTabsFor("hiring_manager").map((t) => t.label)).toContain("Onboarding");
    expect(settingsTabsFor("admin").map((t) => t.label)).toContain("Onboarding");
    expect(settingsTabsFor("interviewer").map((t) => t.label)).not.toContain("Onboarding");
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

  it("cleanup: a task edit from an older copy is refused; a retired template takes no new task; an unattached upload is let go; staff can open an attached file", async () => {
    const { hm, chad } = await setup();
    const id = await newTemplate(hm);
    const opened = (await access.listOnboardingTemplates(hm)).find((t) => t.id === id)!.updatedAt.toISOString();
    const added = await access.addOnboardingTask(hm, id, TASK);
    if (!added.ok) throw new Error("add failed");
    // Another editor changed the template after this copy opened.
    expect(await access.updateOnboardingTask(hm, added.data.taskId, { ...TASK, title: "Stale edit" }, opened)).toMatchObject({ ok: false, error: { code: "invalid_input", message: model.TEMPLATE_CHANGED } });
    const fresh = (await access.listOnboardingTemplates(hm)).find((t) => t.id === id)!.updatedAt.toISOString();
    expect(await access.updateOnboardingTask(hm, added.data.taskId, { ...TASK, title: "Fresh edit" }, fresh)).toMatchObject({ ok: true });

    // Upload then cancel: the unattached file is marked removed; a file a task uses is left alone and can be opened.
    const loose = await access.addCompanyFile(hm, { name: "Loose.pdf", bytes: PDF });
    const used = await access.addCompanyFile(hm, { name: "Used.pdf", bytes: PDF });
    if (!loose.ok || !used.ok) throw new Error("upload failed");
    const withFile = await access.addOnboardingTask(hm, id, { ...TASK, title: "Read it", assigneeKind: "new_hire", hireTaskKind: "acknowledge", companyFileId: used.data.id });
    expect(withFile.ok).toBe(true);
    expect(await access.discardCompanyFile(hm, loose.data.id)).toMatchObject({ ok: true });
    expect(await access.discardCompanyFile(hm, used.data.id)).toMatchObject({ ok: true });
    const rows = await getDb().select().from(companyFile);
    expect(rows.find((r) => r.id === loose.data.id)!.removedAt).not.toBeNull();
    expect(rows.find((r) => r.id === used.data.id)!.removedAt).toBeNull();
    expect(await access.openCompanyFile(hm, loose.data.id)).toBeNull();
    const opened2 = await access.openCompanyFile(hm, used.data.id);
    expect(opened2).toMatchObject({ fileName: "Used.pdf", contentType: "application/pdf", size: PDF.byteLength });
    await expect(access.openCompanyFile(chad, used.data.id)).rejects.toSatisfy(isAccessRefused);
    expect(await access.discardCompanyFile(chad, loose.data.id)).toMatchObject({ ok: false });

    // A retired template takes no new task.
    expect(await access.retireOnboardingTemplate(hm, id)).toMatchObject({ ok: true });
    expect(await access.addOnboardingTask(hm, id, TASK)).toMatchObject({ ok: false, error: { code: "invalid_input", message: model.TEMPLATE_RETIRED } });
  });

  it("E08-REQ-16: a task takes a title, details, an assignee, a due day from −60 to 90 and two flags", async () => {
    const { hm, staffId } = await setup();
    const id = await newTemplate(hm);
    const bad = async (changes: Record<string, unknown>) => access.addOnboardingTask(hm, id, { ...TASK, ...changes });

    expect(await bad({ dueDay: 91 })).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { dueDay: "Enter a whole number of days from -60 to 90." } } });
    expect(await bad({ dueDay: -61 })).toMatchObject({ ok: false, error: { fields: { dueDay: expect.any(String) } } });
    expect(await bad({ dueDay: 1.5 })).toMatchObject({ ok: false, error: { fields: { dueDay: expect.any(String) } } });
    expect(await bad({ dueDay: "" })).toMatchObject({ ok: false, error: { fields: { dueDay: expect.any(String) } } });
    expect(await bad({ dueDay: "abc" })).toMatchObject({ ok: false, error: { fields: { dueDay: expect.any(String) } } });
    expect(await bad({ title: "Typed", dueDay: " -7 " })).toMatchObject({ ok: true });
    expect(await bad({ title: "" })).toMatchObject({ ok: false, error: { fields: { title: "Enter a title." } } });
    expect(await bad({ title: "x".repeat(121) })).toMatchObject({ ok: false, error: { fields: { title: expect.stringContaining("120") } } });
    expect(await bad({ details: "x".repeat(2001) })).toMatchObject({ ok: false, error: { fields: { details: expect.stringContaining("2,000") } } });
    expect(await bad({ assigneeKind: "user", assigneeUserId: null })).toMatchObject({ ok: false, error: { fields: { assigneeUserId: "Choose a staff member." } } });
    expect(await bad({ assigneeKind: "new_hire", hireTaskKind: null })).toMatchObject({ ok: false, error: { fields: { hireTaskKind: "Choose what the new hire does." } } });
    expect(await bad({ assigneeKind: "someone" })).toMatchObject({ ok: false });

    // The edges are accepted.
    for (const dueDay of [-60, 90, 0]) expect(await bad({ title: `Day ${dueDay}`, dueDay })).toMatchObject({ ok: true });
    expect(await bad({ title: "Max", details: "d".repeat(2000), dueDay: 7 })).toMatchObject({ ok: true });
    expect(await bad({ title: "t".repeat(120), dueDay: 8 })).toMatchObject({ ok: true });

    const named = await bad({ title: "Pat sets up the sound desk", assigneeKind: "user", assigneeUserId: staffId, onlyIfMinors: true });
    expect(named.ok).toBe(true);
    const detail = await access.getOnboardingTemplate(hm, id);
    expect(detail?.tasks.find((t) => t.title === "Pat sets up the sound desk")).toMatchObject({ assigneeKind: "user", assigneeUserId: staffId, assigneeName: "Pat Staff", onlyIfMinors: true, hireTaskKind: null });
    // A staff member who is not an active user is refused.
    expect(await bad({ assigneeKind: "user", assigneeUserId: uuidv7() })).toMatchObject({ ok: false, error: { fields: { assigneeUserId: model.ASSIGNEE_GONE } } });
    await ownerDb().execute(sql`update "user" set active = false where id = ${staffId}`);
    expect(await bad({ assigneeKind: "user", assigneeUserId: staffId })).toMatchObject({ ok: false });
    expect((await access.listAssignableUsers(hm)).map((u) => u.name)).not.toContain("Pat Staff");
  });

  it("E08-REQ-16, 17: only a New hire task has a kind; fields that do not apply are dropped; the DB refuses the rest", async () => {
    const { hm, staffId } = await setup();
    const id = await newTemplate(hm);
    for (const kind of model.hireTaskKinds) {
      expect(await access.addOnboardingTask(hm, id, { ...TASK, title: kind, assigneeKind: "new_hire", hireTaskKind: kind })).toMatchObject({ ok: true });
    }
    // A Hiring manager task that arrives with a stale kind, staff member or file keeps none of them.
    const stale = await access.addOnboardingTask(hm, id, { ...TASK, title: "Stale", assigneeKind: "hiring_manager", hireTaskKind: "tick", assigneeUserId: staffId, companyFileId: uuidv7() });
    expect(stale.ok).toBe(true);
    const rows = await tasksOf(id);
    expect(rows.find((r) => r.title === "Stale")).toMatchObject({ hireTaskKind: null, assigneeUserId: null, companyFileId: null });
    expect(rows.map((r) => r.hireTaskKind).filter(Boolean).sort()).toEqual(["acknowledge", "details", "tick", "upload"]);

    // The database refuses what the app never sends.
    const owner = ownerDb();
    const row = { id: uuidv7(), templateId: id, position: 99, title: "x", assigneeKind: "hiring_manager" as const, dueDay: 0 };
    await expect(owner.insert(onboardingTemplateTask).values({ ...row, hireTaskKind: "tick" })).rejects.toThrow();
    await expect(owner.insert(onboardingTemplateTask).values({ ...row, assigneeKind: "new_hire" })).rejects.toThrow();
    await expect(owner.insert(onboardingTemplateTask).values({ ...row, dueDay: 91 })).rejects.toThrow();
    await expect(owner.insert(onboardingTemplateTask).values({ ...row, assigneeKind: "user" })).rejects.toThrow();
  });

  it("E08-REQ-18: a file is stored as a company file with the document rules; a 30 MB file is refused", async () => {
    const { hm } = await setup();
    const big = new Uint8Array(30 * 1024 * 1024);
    big.set(PDF);
    expect(await access.addCompanyFile(hm, { name: "Handbook.pdf", bytes: big })).toMatchObject({ ok: false, error: { code: "file_refused", message: "Larger than the 25 MB limit." } });
    expect(await access.addCompanyFile(hm, { name: "Tool.exe", bytes: PDF })).toMatchObject({ ok: false, error: { code: "file_refused" } });
    expect(await access.addCompanyFile(hm, { name: "Fake.pdf", bytes: enc("not a pdf") })).toMatchObject({ ok: false, error: { code: "file_refused" } });
    expect(await access.addCompanyFile(hm, { name: "Empty.pdf", bytes: new Uint8Array(0) })).toMatchObject({ ok: false, error: { code: "file_refused" } });
    expect(await getDb().select().from(companyFile)).toHaveLength(0);

    const stored = await access.addCompanyFile(hm, { name: "Staff handbook.pdf", bytes: PDF });
    expect(stored).toMatchObject({ ok: true, data: { fileName: "Staff handbook.pdf", mediaType: "application/pdf", byteSize: PDF.byteLength } });
    if (!stored.ok) return;
    const [row] = await getDb().select().from(companyFile);
    expect(row).toMatchObject({ id: stored.data.id, storageKey: `company/${stored.data.id}`, createdBy: hm.userId, removedAt: null });
    const object = await (await import("@/src/platform/files")).getFileStore().get(row.storageKey);
    expect(object?.size).toBe(PDF.byteLength);

    const event = (await templateEvents()).find((e) => e.action === "onboarding.company_file.added" && e.outcome === "allowed")!;
    expect(event.details).toEqual({ mediaType: "application/pdf", sizeBytes: PDF.byteLength });
    expect(JSON.stringify(event)).not.toContain("handbook");
  });

  it("E08-REQ-17, 18: a Read and acknowledge task keeps its file; changing the kind releases it", async () => {
    const { hm } = await setup();
    const id = await newTemplate(hm);
    const stored = await access.addCompanyFile(hm, { name: "Policy.pdf", bytes: PDF });
    if (!stored.ok) throw new Error("setup");
    const added = await access.addOnboardingTask(hm, id, { ...TASK, title: "Read the policy", assigneeKind: "new_hire", hireTaskKind: "acknowledge", companyFileId: stored.data.id });
    if (!added.ok) throw new Error("setup");
    expect((await access.getOnboardingTemplate(hm, id))?.tasks[0].file).toMatchObject({ id: stored.data.id, fileName: "Policy.pdf", byteSize: PDF.byteLength });
    // A file that does not exist is refused.
    expect(await access.addOnboardingTask(hm, id, { ...TASK, assigneeKind: "new_hire", hireTaskKind: "acknowledge", companyFileId: uuidv7() })).toMatchObject({ ok: false, error: { fields: { companyFileId: model.FILE_GONE } } });

    expect(await access.updateOnboardingTask(hm, added.data.taskId, { ...TASK, title: "Tick it", assigneeKind: "new_hire", hireTaskKind: "tick" })).toMatchObject({ ok: true });
    expect((await access.getOnboardingTemplate(hm, id))?.tasks[0]).toMatchObject({ hireTaskKind: "tick", file: null });
    const [row] = await getDb().select().from(companyFile).where(eq(companyFile.id, stored.data.id));
    expect(row.removedAt).not.toBeNull();
  });

  it("a file shared by a copy stays in use until its last task goes; a task keeps a deactivated assignee; ties in position still move", async () => {
    const { hm, staffId } = await setup();
    const id = await newTemplate(hm);
    const stored = await access.addCompanyFile(hm, { name: "Policy.pdf", bytes: PDF });
    if (!stored.ok) throw new Error("setup");
    const added = await access.addOnboardingTask(hm, id, { ...TASK, assigneeKind: "new_hire", hireTaskKind: "acknowledge", companyFileId: stored.data.id });
    if (!added.ok) throw new Error("setup");
    const copy = await access.createOnboardingTemplate(hm, { name: "Copy", copyFromId: id });
    if (!copy.ok) throw new Error("setup");
    const copied = (await access.getOnboardingTemplate(hm, copy.data.id))!.tasks[0];
    const removedAt = async () => (await getDb().select().from(companyFile).where(eq(companyFile.id, stored.data.id)))[0].removedAt;
    await access.removeOnboardingTask(hm, copied.id);
    expect(await removedAt()).toBeNull();
    await access.removeOnboardingTask(hm, added.data.taskId);
    expect(await removedAt()).not.toBeNull();
    // Attaching it again makes it live again.
    expect(await access.addOnboardingTask(hm, id, { ...TASK, assigneeKind: "new_hire", hireTaskKind: "acknowledge", companyFileId: stored.data.id })).toMatchObject({ ok: true });
    expect(await removedAt()).toBeNull();

    const named = await access.addOnboardingTask(hm, id, { ...TASK, title: "Named", assigneeKind: "user", assigneeUserId: staffId });
    if (!named.ok) throw new Error("setup");
    await ownerDb().execute(sql`update "user" set active = false where id = ${staffId}`);
    expect(await access.updateOnboardingTask(hm, named.data.taskId, { ...TASK, title: "Named again", assigneeKind: "user", assigneeUserId: staffId })).toMatchObject({ ok: true });

    // Equal positions (never expected) are repaired by a move, in the right direction.
    const one = await access.addOnboardingTask(hm, id, { ...TASK, title: "T1", dueDay: 40 });
    const two = await access.addOnboardingTask(hm, id, { ...TASK, title: "T2", dueDay: 40 });
    if (!one.ok || !two.ok) throw new Error("setup");
    await ownerDb().execute(sql`update onboarding_template_task set position = 500 where id in (${one.data.taskId}, ${two.data.taskId})`);
    await access.moveOnboardingTask(hm, two.data.taskId, "up");
    expect((await access.getOnboardingTemplate(hm, id))!.tasks.filter((t) => t.dueDay === 40).map((t) => t.title)).toEqual(["T2", "T1"]);
    expect(await access.moveOnboardingTask(hm, two.data.taskId, "sideways" as "up")).toMatchObject({ ok: false });
  });

  it("E08-REQ-19: tasks list by due day, then the order the user set; moves swap only within a due day", async () => {
    const { hm } = await setup();
    const id = await newTemplate(hm);
    const add = async (title: string, dueDay: number) => {
      const r = await access.addOnboardingTask(hm, id, { ...TASK, title, dueDay });
      if (!r.ok) throw new Error("setup");
      return r.data.taskId;
    };
    const late = await add("Late", 10);
    const a = await add("A", -3);
    const b = await add("B", -3);
    const c = await add("C", -3);
    const order = async () => (await access.getOnboardingTemplate(hm, id))!.tasks.map((t) => t.title).join(",");
    expect(await order()).toBe("A,B,C,Late");

    expect(await access.moveOnboardingTask(hm, c, "up")).toMatchObject({ ok: true, data: { moved: true } });
    expect(await order()).toBe("A,C,B,Late");
    expect(await access.moveOnboardingTask(hm, a, "down")).toMatchObject({ ok: true, data: { moved: true } });
    expect(await order()).toBe("C,A,B,Late");
    // At the edge of its due day it stays, with no event.
    const events = (await templateEvents()).length;
    expect(await access.moveOnboardingTask(hm, c, "up")).toMatchObject({ ok: true, data: { moved: false } });
    expect(await access.moveOnboardingTask(hm, b, "down")).toMatchObject({ ok: true, data: { moved: false } });
    expect(await access.moveOnboardingTask(hm, late, "up")).toMatchObject({ ok: true, data: { moved: false } });
    expect((await templateEvents()).length).toBe(events);
    expect(await order()).toBe("C,A,B,Late");
    // A new task on an earlier day sorts first whatever its position.
    await add("Early", -30);
    expect(await order()).toBe("Early,C,A,B,Late");
    // Starter order: the three −3 tasks keep their listed order.
    const starter = (await access.getOnboardingTemplate(hm, model.STARTER_TEMPLATE_ID))!.tasks.map((t) => t.title);
    expect(starter.slice(1, 6)).toEqual(["Prepare the workspace and keys", "Church email account", "Staff handbook acknowledged", "Emergency contact", "Child-safety policy acknowledged"]);
  });

  it("remove a task: the rest stay and the event names the task id and the change only", async () => {
    const { hm } = await setup();
    const id = await newTemplate(hm);
    const one = await access.addOnboardingTask(hm, id, { ...TASK, title: "One" });
    const two = await access.addOnboardingTask(hm, id, { ...TASK, title: "Two" });
    if (!one.ok || !two.ok) throw new Error("setup");
    expect(await access.removeOnboardingTask(hm, one.data.taskId)).toMatchObject({ ok: true });
    expect((await tasksOf(id)).map((t) => t.title)).toEqual(["Two"]);
    expect(await access.removeOnboardingTask(hm, one.data.taskId)).toMatchObject({ ok: false, error: { code: "not_found" } });
    const removed = (await templateEvents()).find((e) => (e.details as { change?: string }).change === "task_removed")!;
    expect(removed.details).toEqual({ change: "task_removed", taskId: one.data.taskId });
    expect(removed.recordId).toBe(id);
  });

  it("copy: a new template can start from another's tasks, and editing one never changes the other", async () => {
    const { hm } = await setup();
    const copy = await access.createOnboardingTemplate(hm, { name: "Starter copy", copyFromId: model.STARTER_TEMPLATE_ID });
    if (!copy.ok) throw new Error(JSON.stringify(copy));
    expect(copy.data.taskCount).toBe(10);
    const copied = await access.getOnboardingTemplate(hm, copy.data.id);
    const original = await access.getOnboardingTemplate(hm, model.STARTER_TEMPLATE_ID);
    expect(copied?.tasks.map((t) => [t.title, t.dueDay, t.onlyIfMinors])).toEqual(original?.tasks.map((t) => [t.title, t.dueDay, t.onlyIfMinors]));
    expect(new Set([...copied!.tasks, ...original!.tasks].map((t) => t.id)).size).toBe(20);
    await access.removeOnboardingTask(hm, copied!.tasks[0].id);
    expect((await access.getOnboardingTemplate(hm, model.STARTER_TEMPLATE_ID))?.tasks).toHaveLength(10);
    expect(await access.createOnboardingTemplate(hm, { name: "Ghost", copyFromId: uuidv7() })).toMatchObject({ ok: false, error: { code: "not_found" } });
    const created = (await templateEvents()).find((e) => e.action === "onboarding.template.created" && (e.details as { copied?: boolean }).copied)!;
    expect(nonIdDetails(created.details as Record<string, unknown>, ENUMS)).toEqual([]);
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
