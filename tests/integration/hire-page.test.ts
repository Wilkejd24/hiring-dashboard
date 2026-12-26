// The new hire's page: its tasks, note and people.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { acknowledgeTask, getWelcomeTasks, tickTask } from "@/data/access/new-hire-tasks";
import { addOnboardingTask, editOnboardingTask, saveWelcomeDetails, startOnboarding } from "@/data/access/onboarding";
import { getOnboarding } from "@/data/access/onboarding-reads";
import { saveGoodToKnow } from "@/data/access/good-to-know";
import { user } from "@/data/core/schema";
import { countdownLabel, nextTask } from "@/data/hiring/hire-page-model";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { companyFile, onboardingTask } from "@/data/hiring/schema";
import { churchDate } from "@/data/core/church-date";
import { getDb } from "@/data/platform/db";
import { context, setup, blank, welcome, hirePage, render, suiteHooks } from "./hire-page-setup";

describe("the countdown and the next task (story 20.1)", () => {
  it("counts church days: days to go, Tomorrow, Today, then nothing", () => {
    const at = (instant: string) => countdownLabel(churchDate(new Date(instant)), "2027-01-18");
    expect(at("2027-01-12T18:00:00Z")).toBe("6 days to go");
    expect(at("2027-01-17T05:59:00Z")).toBe("2 days to go"); // still the 16th in church time
    expect(at("2027-01-17T06:00:00Z")).toBe("Tomorrow");
    expect(at("2027-01-18T05:59:00Z")).toBe("Tomorrow");
    expect(at("2027-01-18T06:00:00Z")).toBe("Today");
    expect(at("2027-01-19T05:59:00Z")).toBe("Today");
    expect(at("2027-01-19T06:00:00Z")).toBeNull();
    // Summer time: church midnight is 05:00 UTC.
    expect(countdownLabel(churchDate(new Date("2027-06-07T05:00:00Z")), "2027-06-07")).toBe("Today");
  });

  it("is the first open task in due order; none when all are done", () => {
    expect(nextTask([{ state: "done", n: 1 }, { state: "open", n: 2 }, { state: "open", n: 3 }])?.n).toBe(2);
    expect(nextTask([{ state: "done" }])).toBeNull();
    expect(nextTask([])).toBeNull();
  });
});

describe("the new hire's page (story 20.1)", () => {
  suiteHooks();

  it("with nothing filled in, shows the header alone and no empty section", async () => {
    const { hm, id } = await setup();
    const token = await welcome(hm, id);
    const html = await render(token);
    expect(html).toContain("Welcome, Jordan!");
    expect(html).toContain("14 days to go");
    for (const section of ["welcome-note", "welcome-tasks", "welcome-arrive", "welcome-people", "welcome-know"]) expect(html).not.toContain(`data-testid="${section}"`);
  });

  it("Hired to finished tasks: every starter task of the new hire's can be done, and the page follows along", async () => {
    const { hm, id } = await setup();
    expect((await startOnboarding(hm, id, { templateId: STARTER_TEMPLATE_ID })).ok).toBe(true);
    // Something to read, or the starter handbook task can't be ticked.
    await getDb().update(onboardingTask).set({ details: "Ask at the office for a copy." }).where(eq(onboardingTask.title, "Staff handbook acknowledged"));
    const token = await welcome(hm, id);
    const own = async () => {
      const page = await getWelcomeTasks(token, context);
      if (page.state !== "ok") throw new Error("refused");
      return page.tasks;
    };
    const all = await own();
    expect(all.length).toBeGreaterThan(0);
    expect(await render(token)).toContain(`href="/my/welcome-tasks/${all[0].id}"`);
    for (const task of all) {
      if (task.kind === "acknowledge") expect((await acknowledgeTask(token, task.id, true, context)).status).toBe(200);
      else if (task.kind === "tick") expect((await tickTask(token, task.id, context)).status).toBe(200);
      else expect(["details", "upload"]).toContain(task.kind); // their forms are covered by new-hire-tasks.test.ts
    }
    const html = await render(token);
    const done = (await own()).filter((t) => t.state === "done").length;
    expect(html).toContain(`${done} of ${all.length} done`);
  });

  it("a read-and-sign task with nothing to read can't be ticked, is never next, and is not done", async () => {
    const { hm, id } = await setup();
    await startOnboarding(hm, id, { templateId: STARTER_TEMPLATE_ID });
    const token = await welcome(hm, id);
    const own = async () => {
      const page = await getWelcomeTasks(token, context);
      if (page.state !== "ok") throw new Error("refused");
      return page.tasks;
    };
    const handbook = (await own()).find((t) => t.title === "Staff handbook acknowledged")!;
    expect(handbook.notReady).toBe(true);
    expect(nextTask(await own())?.title).toBe("Emergency contact");
    expect(await render(token)).toContain("Not ready yet");
    const refused = await acknowledgeTask(token, handbook.id, true, context);
    expect(refused).toMatchObject({ status: 409, body: { error: { code: "task_not_ready" } } });

    await getDb().update(onboardingTask).set({ state: "done", doneAt: new Date() }).where(eq(onboardingTask.title, "Emergency contact"));
    const waiting = await render(token);
    expect(waiting).toContain("Nothing to do right now");
    expect(waiting).toContain("1 of 2 done");
    expect(waiting).not.toContain("All done");
    expect(waiting).not.toContain('data-testid="welcome-next-start"');

    // Written instructions are enough.
    await getDb().update(onboardingTask).set({ details: "Ask at the office for a copy." }).where(eq(onboardingTask.id, handbook.id));
    expect((await own()).find((t) => t.id === handbook.id)!.notReady).toBe(false);
    expect((await acknowledgeTask(token, handbook.id, true, context)).status).toBe(200);
    expect(await render(token)).toContain("All done");
  });

  it("staff attach a file to a task already on a hire's list; a removed copy counts as no file", async () => {
    const { hm, ivy, id } = await setup();
    await startOnboarding(hm, id, { templateId: STARTER_TEMPLATE_ID });
    const token = await welcome(hm, id);
    const task = async () => (await getOnboarding(hm, id))!.tasks.find((t) => t.title === "Staff handbook acknowledged")!;
    const hireView = async () => {
      const page = await getWelcomeTasks(token, context);
      if (page.state !== "ok") throw new Error("refused");
      return page.tasks.find((t) => t.title === "Staff handbook acknowledged")!;
    };
    const addFile = async () => {
      const fileId = uuidv7();
      await getDb().insert(companyFile).values({ id: fileId, storageKey: `company/${fileId}`, fileName: "Handbook.pdf", mediaType: "application/pdf", byteSize: 17 });
      return fileId;
    };
    const stored = async (fileId: string) => (await getDb().select().from(companyFile).where(eq(companyFile.id, fileId)))[0];
    const { id: taskId, dueDate } = await task();
    const form = { title: "Staff handbook acknowledged", assigneeKind: "new_hire", hireTaskKind: "acknowledge", dueDate };
    const first = await addFile();

    expect(await editOnboardingTask(ivy, taskId, { ...form, companyFileId: first })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await editOnboardingTask(hm, taskId, { ...form, companyFileId: uuidv7() })).toMatchObject({ ok: false, error: { fields: { companyFileId: expect.any(String) } } });
    expect(await editOnboardingTask(hm, taskId, { ...form, companyFileId: first })).toMatchObject({ ok: true });
    expect((await task()).file).toMatchObject({ id: first, fileName: "Handbook.pdf" });
    expect(await hireView()).toMatchObject({ notReady: false, file: { fileName: "Handbook.pdf" } });

    // An edit that says nothing about the file keeps it.
    expect(await editOnboardingTask(hm, taskId, form)).toMatchObject({ ok: true });
    expect((await task()).file?.id).toBe(first);

    await getDb().update(companyFile).set({ removedAt: new Date() }).where(eq(companyFile.id, first));
    expect((await task()).file).toBeNull();
    expect(await hireView()).toMatchObject({ notReady: true, file: null });
    expect((await acknowledgeTask(token, taskId, true, context)).status).toBe(409);
    expect(await editOnboardingTask(hm, taskId, form)).toMatchObject({ ok: true });

    // Replacing or taking off a file lets the old one go.
    const second = await addFile();
    const third = await addFile();
    expect(await editOnboardingTask(hm, taskId, { ...form, companyFileId: second })).toMatchObject({ ok: true });
    expect(await editOnboardingTask(hm, taskId, { ...form, companyFileId: third })).toMatchObject({ ok: true });
    expect((await stored(second)).removedAt).toBeInstanceOf(Date);
    expect(await editOnboardingTask(hm, taskId, { ...form, companyFileId: null })).toMatchObject({ ok: true });
    expect((await stored(third)).removedAt).toBeInstanceOf(Date);
    expect((await task()).file).toBeNull();

    const fourth = await addFile();
    expect(await addOnboardingTask(hm, id, { ...form, title: "Another policy", companyFileId: fourth })).toMatchObject({ ok: true });
    expect((await getOnboarding(hm, id))!.tasks.find((t) => t.title === "Another policy")!.file?.id).toBe(fourth);
  });

  it("shows the note, the people once each and good to know; an inactive person is dropped, with their note", async () => {
    const { hm, morgan, taylor, lee, id } = await setup();
    const details = { ...blank, note: "Glad it's you.", noteFromUserId: lee.id, buddyUserId: morgan.id, supervisorUserId: taylor.id, contactUserId: morgan.id };
    expect(await saveWelcomeDetails(hm, id, details)).toMatchObject({ ok: true });
    expect(await saveGoodToKnow(hm, { items: [{ question: "Where to park", answer: "The east lot." }], updatedAt: null })).toMatchObject({ ok: true });
    const token = await welcome(hm, id);
    expect(await hirePage(token)).toMatchObject({
      note: { text: "Glad it's you.", fromName: "Pastor Lee" },
      people: [
        { name: "Morgan Reed", email: "morgan@example.org", roles: ["contact", "buddy"] },
        { name: "Taylor Moss", email: "taylor@example.org", roles: ["supervisor"] },
      ],
      goodToKnow: [{ question: "Where to park", answer: "The east lot." }],
    });
    // Of staff, only the chosen people's names and emails; the note's author by name only.
    const shown = JSON.stringify(await hirePage(token));
    expect(shown).not.toContain("lee@example.org");
    expect(shown).not.toContain("hm@example.org");
    for (const staff of [morgan, taylor, lee]) expect(shown).not.toContain(staff.id);

    await getDb().update(user).set({ active: false }).where(eq(user.id, morgan.id));
    await getDb().update(user).set({ active: false }).where(eq(user.id, lee.id));
    expect(await hirePage(token)).toMatchObject({ note: null, people: [{ name: "Taylor Moss", roles: ["supervisor"] }] });
    expect(await saveWelcomeDetails(hm, id, details)).toMatchObject({ ok: false, error: { fields: expect.any(Object) } });
  });

  it("keeps the note to its length and asks who it is from", async () => {
    const { hm, lee, id } = await setup();
    expect(await saveWelcomeDetails(hm, id, { ...blank, note: "Hello" })).toMatchObject({ ok: false, error: { fields: { noteFromUserId: expect.any(String) } } });
    expect(await saveWelcomeDetails(hm, id, { ...blank, note: "x".repeat(601), noteFromUserId: lee.id })).toMatchObject({ ok: false, error: { fields: { note: expect.any(String) } } });
    expect(await saveWelcomeDetails(hm, id, { ...blank, note: "x".repeat(600), noteFromUserId: lee.id })).toMatchObject({ ok: true });
  });
});
