import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AccessRefusedError } from "@/data/access";
import { deleteInterviewTemplate, getInterviewTemplates, saveInterviewTemplate } from "@/data/access/interview-templates";
import { bookInterview, changeInterview, loadScheduleData, listInterviews } from "@/data/access/interviews";
import { interview } from "@/data/hiring/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, openRole, readEmails, resetDatabase } from "./helpers";

/** Epic 16 story 6: saved interview setups. Every person here is made up. */

let tasks: AfterResponseTask[] = [];
/** Email goes out after the response; this runs what was queued. */
async function flush() {
  for (const task of tasks.splice(0)) await task();
}

beforeEach(async () => {
  await resetDatabase();
  await clearEmails();
  tasks = [];
  setAfterResponseForTests((task) => tasks.push(task));
});
afterEach(() => setAfterResponseForTests(null));

async function world() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const pat = await addUser({ email: "pat@example.org", name: "Pat Panel", appRole: "interviewer" });
  const gone = await addUser({ email: "gone@example.org", name: "Gone Person", appRole: "interviewer", active: false });
  const r = await openRole(hm, "Organist");
  const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, pat, gone, sam, chad: actorFor(pat) };
}

const setup = (over: Record<string, unknown> = {}) => ({
  name: "Music panel",
  typeId: "video",
  lengthMinutes: 90,
  place: "https://meet.example.org/music",
  interviewerNote: "Ask about sight reading.",
  interviewerIds: [] as string[],
  ...over,
});

describe("interview templates", () => {
  it("hiring managers save, edit and delete them; the audit holds ids and counts only", async () => {
    const w = await world();
    const saved = await saveInterviewTemplate(w.hm, null, setup({ interviewerIds: [w.pat.id] }));
    expect(saved.ok, JSON.stringify(saved)).toBe(true);
    const first = await getInterviewTemplates(w.hm);
    const { staff } = first;
    let { templates } = first;
    expect(templates).toEqual([expect.objectContaining({ name: "Music panel", typeId: "video", lengthMinutes: 90, interviewerIds: [w.pat.id] })]);
    expect(staff.map((s) => s.id)).not.toContain(w.gone.id);

    const id = templates[0].id;
    expect((await saveInterviewTemplate(w.hm, id, setup({ name: "Music", typeId: "phone", place: "" }))).ok).toBe(true);
    ({ templates } = await getInterviewTemplates(w.hm));
    expect(templates[0]).toMatchObject({ name: "Music", typeId: "phone", interviewerIds: [] });

    expect((await deleteInterviewTemplate(w.hm, id)).ok).toBe(true);
    expect((await getInterviewTemplates(w.hm)).templates).toEqual([]);

    const events = (await auditEvents()).filter((e) => e.action.startsWith("interview_template."));
    expect(events.map((e) => e.action).sort()).toEqual(["interview_template.deleted", "interview_template.saved", "interview_template.saved"]);
    expect(JSON.stringify(events.map((e) => e.details))).not.toMatch(/Music|sight reading|meet\.example/);
  });

  it("refuses duplicate names, inactive interviewers, plain links and people without the permission", async () => {
    const w = await world();
    expect((await saveInterviewTemplate(w.hm, null, setup())).ok).toBe(true);
    expect((await saveInterviewTemplate(w.hm, null, setup({ name: "MUSIC PANEL" }))).ok).toBe(false);
    expect((await saveInterviewTemplate(w.hm, null, setup({ name: "Other", interviewerIds: [w.gone.id] }))).ok).toBe(false);
    expect((await saveInterviewTemplate(w.hm, null, setup({ name: "Other", place: "http://meet.example.org/x" }))).ok).toBe(false);
    expect(await saveInterviewTemplate(w.chad, null, setup({ name: "Mine" }))).toMatchObject({ ok: false, error: { code: "forbidden" } });
    await expect(getInterviewTemplates(w.chad)).rejects.toBeInstanceOf(AccessRefusedError);
  });

  it("are offered when scheduling, and the notes for interviewers stay out of email", async () => {
    const w = await world();
    await saveInterviewTemplate(w.hm, null, setup({ interviewerIds: [w.pat.id] }));
    const data = await loadScheduleData(w.hm, w.sam);
    expect(data.ok && data.data.templates.map((t) => t.name)).toEqual(["Music panel"]);

    await clearEmails();
    const form = {
      title: "Music panel",
      startsAt: new Date(Math.floor(Date.now() / 900_000) * 900_000 + 3 * 86_400_000).toISOString(),
      lengthMinutes: 90,
      placeKind: "video",
      place: "https://meet.example.org/music",
      note: "",
      interviewerNote: "Ask about sight reading.",
      interviewerIds: [w.pat.id],
      mode: "email",
      force: false,
    };
    const booked = await bookInterview(w.hm, w.sam, form);
    expect(booked.ok, JSON.stringify(booked)).toBe(true);
    await flush();
    expect((await listInterviews(w.chad, w.sam)).items[0].interviewerNote).toBe("Ask about sight reading.");
    const sent = await readEmails();
    expect(sent.length).toBeGreaterThan(0);
    expect(JSON.stringify(sent)).not.toContain("sight reading");

    // Changing only the staff note saves it and emails nobody.
    await clearEmails();
    const [row] = await getDb().select().from(interview);
    const changed = await changeInterview(w.hm, row.id, { ...form, interviewerNote: "Bring the hymnal." });
    expect(changed.ok, JSON.stringify(changed)).toBe(true);
    await flush();
    expect((await listInterviews(w.hm, w.sam)).items[0].interviewerNote).toBe("Bring the hymnal.");
    expect(await readEmails()).toEqual([]);
  });
});
