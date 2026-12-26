import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { editPost, getBoards, markOtherPosted, markPosted, takeDownPost, undoPost } from "@/data/access/board-posts";
import { changeRoleStatus } from "@/data/access/roles";
import { getToday } from "@/data/access/today";
import { applyLink, defaultEndsOn } from "@/data/hiring/board-posts";
import { descriptionPlain } from "@/data/hiring/board-text";
import { SHORT_POSTS, shortPost, type ShortPostFields } from "@/data/hiring/short-posts";
import { sourceLabel } from "@/data/hiring/sources";
import { JOB_BOARDS, MANUAL_BOARDS } from "@/data/hiring/job-boards";
import { jobPostReminders } from "@/data/hiring/job-post-reminders";
import { application, jobBoardPost, role } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase } from "./helpers";

/** Story 13.4 (E13-REQ-30..36): Post to job boards. */

const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
const day = (offset: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const r = await openRole(hm);
  await ownerDb().update(role).set({ takesApplications: true, publicDescription: "A **bold** job.\n\n- one\n- two" }).where(eq(role.id, r.id));
  return { hm, chad, role: r };
}

const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);
const ENUMS = new Set(["indeed", "linkedin", "other", "board_post.marked", "role.manage", "allowed", "refused"]);

describe("board list (E13-REQ-30)", () => {
  it("is in the specified order and every key is unique", () => {
    expect(JOB_BOARDS.map((b) => b.key)).toEqual(["google", "website", "indeed", "linkedin", "illinoisjoblink", "churchjobscafe", "churchposting", "churchstaffing", "ministryjobs", "churchjobsnet", "churchjobfinder"]);
    expect(new Set(JOB_BOARDS.map((b) => b.key)).size).toBe(JOB_BOARDS.length);
    for (const b of MANUAL_BOARDS) expect(b.key).toMatch(/^[a-z0-9_-]{1,40}$/);
  });
  it("lists free boards before paid ones, each with a post page, a one-line tip and a source label", () => {
    const paid = MANUAL_BOARDS.map((b) => b.paid);
    expect(paid).toEqual([...paid].sort((a, b) => Number(a) - Number(b)));
    for (const b of MANUAL_BOARDS) {
      expect(b.postUrl).toMatch(/^https:\/\//);
      expect(b.tip).not.toBe("");
      expect(sourceLabel(b.key)).not.toMatch(/^Other/);
    }
  });
  it("builds the apply link and the default end date", () => {
    expect(applyLink("https://x.org/", "abc", "indeed")).toBe("https://x.org/jobs/abc?source=indeed");
    expect(defaultEndsOn("indeed", "2027-01-01")).toBe("2027-01-31");
    expect(defaultEndsOn("linkedin", "2027-01-01")).toBe("2027-01-15");
  });
  it("copies the description as plain text with paragraphs and list lines", () => {
    expect(descriptionPlain("# Title\n\nA **bold** job.\n\n- one\n- two\n\n1. a\n2. b")).toBe("Title\n\nA bold job.\n\n- one\n- two\n\n1. a\n2. b");
  });
});

describe("short posts", () => {
  const full: ShortPostFields = {
    title: "Youth Pastor",
    church: "Christ Community Church",
    town: "Lemont",
    location: "Lemont, IL",
    employmentType: "Full-time",
    pay: "$52,000 a year",
    applyBy: "Jan 15, 2027",
    hook: "Walk with teenagers as they grow in faith",
  };
  const bare: ShortPostFields = { ...full, employmentType: null, pay: null, applyBy: null, hook: null };
  const posts = (f: ShortPostFields) => SHORT_POSTS.map((p) => [p.key, shortPost(p.key, f, "https://x.org", "abc")] as const);

  it("carries the role's fields and its own tagged apply link, without hashtags or emoji", () => {
    for (const [key, text] of posts(full)) {
      for (const part of ["Christ Community Church in Lemont", "Youth Pastor (Full-time)", "faith.", "Pay: $52,000 a year.", "Apply by Jan 15, 2027.", key === "bulletin" ? "https://x.org/jobs?source=bulletin" : key === "instagram" ? "Apply at x.org/jobs" : `https://x.org/jobs/abc?source=${key}`]) expect(text).toContain(part);
      expect(text).not.toContain("Lemont, IL");
      expect(text).not.toMatch(/#|\p{Extended_Pictographic}/u);
      expect(sourceLabel(key)).not.toMatch(/^Other/);
    }
  });
  it("leaves out the sentences for missing fields", () => {
    for (const [, text] of posts(bare)) {
      expect(text).toContain("is hiring: Youth Pastor.");
      expect(text).not.toMatch(/Pay:|Apply by|null|undefined|\(\)|\n\n\n| {2}/);
    }
  });
  it("names a location that is not the church's town, and keeps the bulletin short", () => {
    for (const [, text] of posts({ ...full, location: "Remote" })) expect(text).toContain("(Full-time, Remote)");
    const words = shortPost("bulletin", full, "https://x.org", "abc").split(/\s+/).length;
    expect(words).toBeGreaterThan(30);
    expect(words).toBeLessThan(65);
  });
});

describe("marks (E13-REQ-34, 36)", () => {
  beforeEach(resetDatabase);

  it("marks Indeed posted with the default dates, edits, takes down, undoes, and audits each without names", async () => {
    const { hm, role: r } = await setup();
    const marked = await markPosted(hm, r.id, { boardKey: "indeed", postedOn: TODAY, endsOn: day(30) });
    expect(marked.ok).toBe(true);
    const view = (await getBoards(hm, r.id))!;
    expect(view.posts).toHaveLength(1);
    expect(view.posts[0]).toMatchObject({ boardKey: "indeed", postedOn: TODAY, endsOn: day(30), takenDownOn: null });
    const id = view.posts[0].id;

    expect((await editPost(hm, id, { postedOn: TODAY, endsOn: day(20) })).ok).toBe(true);
    expect((await takeDownPost(hm, id, { takenDownOn: TODAY })).ok).toBe(true);
    expect((await getBoards(hm, r.id))!.posts[0].takenDownOn).toBe(TODAY);
    expect((await undoPost(hm, id)).ok).toBe(true); // taken down -> back to Posted
    expect((await getBoards(hm, r.id))!.posts[0]).toMatchObject({ takenDownOn: null, endsOn: day(20) });
    expect((await undoPost(hm, id)).ok).toBe(true); // posted -> Not posted
    expect((await getBoards(hm, r.id))!.posts).toHaveLength(0);

    for (const action of ["board_post.marked", "board_post.changed", "board_post.taken_down", "board_post.undone"]) {
      const e = (await events(action)).filter((x) => x.outcome === "allowed");
      expect(e.length, action).toBeGreaterThan(0);
      expect(e[0].details).toMatchObject({ roleId: r.id, postId: id, boardKey: "indeed" });
      expect(nonIdDetails(e[0].details as Record<string, unknown>, ENUMS)).toEqual([]);
    }
    const viewed = (await events("job_boards.viewed")).at(-1)!;
    expect(Object.keys(viewed.details as object).sort()).toEqual(["liveCount", "postCount"]);
  });

  it("refuses a second mark for the same board; Other boards may repeat", async () => {
    const { hm, role: r } = await setup();
    expect((await markPosted(hm, r.id, { boardKey: "indeed", postedOn: TODAY, endsOn: "" })).ok).toBe(true);
    const again = await markPosted(hm, r.id, { boardKey: "indeed", postedOn: TODAY, endsOn: "" });
    expect(again.ok).toBe(false);
    expect(await getDb().select().from(jobBoardPost)).toHaveLength(1);
    for (let i = 0; i < 2; i++) expect((await markOtherPosted(hm, r.id, { boardName: "Diocese list", boardUrl: "https://example.org/jobs", postedOn: TODAY, endsOn: "" })).ok).toBe(true);
    expect(await getDb().select().from(jobBoardPost)).toHaveLength(3);
    // The board's name and address stay out of the audit log.
    const marked = await events("board_post.marked");
    expect(JSON.stringify(marked.map((e) => e.details))).not.toContain("Diocese");
    expect(JSON.stringify(marked.map((e) => e.details))).not.toContain("example.org");
  });

  it("validates dates, name and address with field messages and saves nothing", async () => {
    const { hm, role: r } = await setup();
    const early = await markPosted(hm, r.id, { boardKey: "indeed", postedOn: TODAY, endsOn: day(-1) });
    expect(early).toMatchObject({ ok: false, error: { fields: { endsOn: "End date can't be before the posted date." } } });
    const noName = await markOtherPosted(hm, r.id, { boardName: "  ", boardUrl: "", postedOn: TODAY, endsOn: "" });
    expect(noName).toMatchObject({ ok: false, error: { fields: { boardName: "Enter the board's name." } } });
    const js = await markOtherPosted(hm, r.id, { boardName: "X", boardUrl: "javascript:alert(1)", postedOn: TODAY, endsOn: "" });
    expect(js).toMatchObject({ ok: false, error: { fields: { boardUrl: "Enter a web address starting with https://." } } });
    const unknown = await markPosted(hm, r.id, { boardKey: "google", postedOn: TODAY, endsOn: "" });
    expect(unknown.ok).toBe(false);
    expect(await getDb().select().from(jobBoardPost)).toHaveLength(0);
  });

  it("refuses an interviewer on every write and on the page, records it, and changes nothing", async () => {
    const { hm, chad, role: r } = await setup();
    expect((await markPosted(hm, r.id, { boardKey: "indeed", postedOn: TODAY, endsOn: "" })).ok).toBe(true);
    const id = (await getBoards(hm, r.id))!.posts[0].id;
    expect((await markPosted(chad, r.id, { boardKey: "linkedin", postedOn: TODAY, endsOn: "" })).ok).toBe(false);
    expect((await editPost(chad, id, { postedOn: TODAY, endsOn: "" })).ok).toBe(false);
    expect((await takeDownPost(chad, id, { takenDownOn: TODAY })).ok).toBe(false);
    expect((await undoPost(chad, id)).ok).toBe(false);
    await expect(getBoards(chad, r.id)).rejects.toThrow();
    const refused = (await auditEvents()).filter((e) => e.outcome === "refused" && e.actorUserId === chad.userId);
    expect(refused.map((e) => e.action).sort()).toEqual(["board_post.changed", "board_post.marked", "board_post.taken_down", "board_post.undone", "job_boards.viewed"]);
    expect(await getDb().select().from(jobBoardPost)).toHaveLength(1);
  });

  it("refuses a mark on an unlisted role, edits of a taken-down post, and a stale undo", async () => {
    const { hm, role: r } = await setup();
    expect((await markPosted(hm, r.id, { boardKey: "indeed", postedOn: TODAY, endsOn: "" })).ok).toBe(true);
    const id = (await getBoards(hm, r.id))!.posts[0].id;
    expect((await takeDownPost(hm, id, {})).ok).toBe(true);
    expect((await editPost(hm, id, { postedOn: TODAY, endsOn: "" })).ok).toBe(false);
    expect((await undoPost(hm, id, "posted")).ok).toBe(false); // the page showed Posted, but it was taken down meanwhile
    expect((await getBoards(hm, r.id))!.posts).toHaveLength(1);
    await ownerDb().update(role).set({ takesApplications: false }).where(eq(role.id, r.id));
    expect((await markPosted(hm, r.id, { boardKey: "linkedin", postedOn: TODAY, endsOn: "" })).ok).toBe(false);
    expect((await getBoards(hm, r.id))!.posts).toHaveLength(1);
  });

  it("lets a taken-down board be marked again, and refuses undoing the old take-down while the new post is live", async () => {
    const { hm, role: r } = await setup();
    await markPosted(hm, r.id, { boardKey: "indeed", postedOn: TODAY, endsOn: "" });
    const first = (await getBoards(hm, r.id))!.posts[0].id;
    await takeDownPost(hm, first, {});
    expect((await markPosted(hm, r.id, { boardKey: "indeed", postedOn: TODAY, endsOn: day(30) })).ok).toBe(true);
    expect((await markPosted(hm, r.id, { boardKey: "indeed", postedOn: TODAY, endsOn: "" })).ok).toBe(false);
    expect(await getDb().select().from(jobBoardPost)).toHaveLength(2);
    expect((await undoPost(hm, first, "taken_down")).ok).toBe(false);
  });

  it("counts applications by the board's source label, archived included", async () => {
    const { hm, role: r } = await setup();
    const { addCandidateOk } = await import("./helpers");
    const a = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: "sam@example.org" });
    const b = await addCandidateOk(hm, r.id, { name: "Kim Lee", email: "kim@example.org" });
    const c = await addCandidateOk(hm, r.id, { name: "Lou Park", email: "lou@example.org" });
    const view0 = (await getBoards(hm, r.id))!;
    expect(view0.counts.indeed).toBe(0);
    expect(view0.role.listed).toBe(true);
    expect(view0.role.location).toBe("Lemont, IL");
    expect(view0.role.employmentType).toBeNull();
    for (const [id, source] of [[a, "Indeed"], [b, "Indeed"], [c, "LinkedIn"]] as const) await ownerDb().update(application).set({ source }).where(eq(application.id, id));
    const view = (await getBoards(hm, r.id))!;
    expect(view.counts).toMatchObject({ indeed: 2, linkedin: 1, churchstaffing: 0 });
  });
});

describe("Needs you: Job posts (E13-REQ-35)", () => {
  beforeEach(resetDatabase);
  const roles = (status: string, takesApplications = true): { id: string; title: string; status: string; takesApplications: boolean; applyBy?: string | null }[] => [{ id: "r1", title: "Youth Pastor", status, takesApplications }];
  const post = (endsOn: string | null, takenDownOn: string | null = null) => [{ id: "p1", roleId: "r1", boardKey: "indeed", boardName: null, endsOn, takenDownOn }];
  const run = (posts: ReturnType<typeof post>, r: ReturnType<typeof roles>) => jobPostReminders(posts, r, TODAY, () => "Indeed");

  it("asks to take down a live post once its role is Filled, Closed, On hold or not taking applications", () => {
    for (const status of ["filled", "closed", "on_hold", "draft"]) expect(run(post(null), roles(status)).map((x) => x.kind), status).toEqual(["take_down"]);
    expect(run(post(day(5)), roles("open", false)).map((x) => x.kind)).toEqual(["take_down"]);
  });
  it("asks to take down a post on an Open role whose apply-by date has passed", () => {
    const r = [{ id: "r1", title: "Youth Pastor", status: "open", takesApplications: true, applyBy: day(-1) }];
    expect(run(post(day(5)), r).map((x) => x.kind)).toEqual(["take_down"]);
    expect(run(post(day(5)), [{ ...r[0], applyBy: TODAY }]).map((x) => x.kind)).toEqual([]);
  });
  it("does not ask when the post is taken down or already ended", () => {
    expect(run(post(null, TODAY), roles("filled"))).toEqual([]);
    expect(run(post(day(-1)), roles("filled"))).toEqual([]);
  });
  it("shows Ending soon for a listed role within 3 days, not at 4", () => {
    expect(run(post(day(2)), roles("open")).map((x) => x.kind)).toEqual(["ending_soon"]);
    expect(run(post(TODAY), roles("open")).map((x) => x.kind)).toEqual(["ending_soon"]);
    expect(run(post(day(3)), roles("open")).map((x) => x.kind)).toEqual(["ending_soon"]);
    expect(run(post(day(4)), roles("open"))).toEqual([]);
    expect(run(post(null), roles("open"))).toEqual([]);
  });

  it("reads through Today: a role on hold shows a Take down item and no person", async () => {
    const { hm, role: r } = await setup();
    await markPosted(hm, r.id, { boardKey: "indeed", postedOn: TODAY, endsOn: "" });
    const takeDown = async () => (await getToday(hm)).waiting.filter((w) => w.lines.some((l) => l.kind === "post_take_down"));
    expect(await takeDown()).toEqual([]);
    expect((await changeRoleStatus(hm, r.id, { to: "on_hold" })).ok).toBe(true);
    expect(await takeDown()).toMatchObject([{ person: null, lines: [{ sentence: `Take down the Indeed post for ${r.title}` }] }]);
  });
});
