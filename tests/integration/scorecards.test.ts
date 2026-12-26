import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { listMyScorecardAsks, listScorecards, saveScorecard, saveScorecardItems } from "@/data/access/scorecards";
import { applicantInterviewsTx } from "@/data/access/applicant";
import { getReviewCandidate, getReviewList, nameViewer, openShareLink } from "@/data/access/review";
import { createShareLink } from "@/data/access/share-links";
import { bookInterview } from "@/data/access/interviews";
import { saveInterviewTemplate, getInterviewTemplates } from "@/data/access/interview-templates";
import { interview, interviewScorecard } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, readEmails, resetDatabase } from "./helpers";

/** Epic 16 story 5: interview scorecards. Every person here is made up. */

beforeEach(async () => {
  await resetDatabase();
});

const DAY = 86_400_000;

async function world() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const pat = await addUser({ email: "pat@example.org", name: "Pat Panel", appRole: "interviewer" });
  const lee = await addUser({ email: "lee@example.org", name: "Lee Panel", appRole: "interviewer" });
  const out = await addUser({ email: "out@example.org", name: "Ona Outside", appRole: "interviewer" });
  const r = await openRole(hm, "Organist");
  const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, pat: actorFor(pat), patId: pat.id, lee: actorFor(lee), leeId: lee.id, out: actorFor(out), roleId: r.id, sam };
}

async function book(w: Awaited<ReturnType<typeof world>>, over: Record<string, unknown> = {}) {
  const startsAt = new Date(Math.floor(Date.now() / 900_000) * 900_000 + 2 * DAY);
  const result = await bookInterview(w.hm, w.sam, {
    title: "Panel",
    startsAt: startsAt.toISOString(),
    lengthMinutes: 60,
    placeKind: "in_person",
    place: "1 Example Street",
    note: "",
    interviewerIds: [w.patId, w.leeId],
    mode: "email",
    force: false,
    ...over,
  });
  expect(result.ok, JSON.stringify(result)).toBe(true);
  const [row] = await getDb().select().from(interview);
  return { id: row.id, after: new Date(startsAt.getTime() + DAY) };
}

const card = (over: Record<string, unknown> = {}) => ({ recommendation: "yes", comment: "Played well.", ratings: [{ item: "Musicianship", rating: 3 }], ...over });

describe("scorecards", () => {
  it("opens after the interview, and others' stay hidden until you submit yours", async () => {
    const w = await world();
    expect((await saveScorecardItems(w.hm, w.roleId, "Musicianship\n\nTeamwork\nMusicianship")).ok).toBe(true);
    const i = await book(w);

    expect(await listScorecards(w.pat, w.sam)).toEqual({});
    expect((await saveScorecard(w.pat, i.id, card())).ok).toBe(false);
    expect((await listMyScorecardAsks(w.pat, i.after)).map((a) => a.interviewId)).toEqual([i.id]);

    expect((await saveScorecard(w.pat, i.id, card(), i.after)).ok).toBe(true);
    expect(await listMyScorecardAsks(w.pat, i.after)).toEqual([]);

    const lee = (await listScorecards(w.lee, w.sam, i.after))[i.id];
    expect(lee).toMatchObject({ items: ["Musicianship", "Teamwork"], submitted: 1, expected: 3, canFill: true, cards: [], hidden: true });
    expect(JSON.stringify(lee)).not.toMatch(/Played well|"yes"/);
    const hm = (await listScorecards(w.hm, w.sam, i.after))[i.id];
    expect(hm.cards.map((c) => c.userId)).toEqual([w.patId]);
    expect(await listScorecards(w.out, w.sam, i.after)).toEqual({});
    expect((await saveScorecard(w.out, i.id, card(), i.after)).ok).toBe(false);

    expect((await saveScorecard(w.lee, i.id, card({ recommendation: "no" }), i.after)).ok).toBe(true);
    const seen = (await listScorecards(w.lee, w.sam, i.after))[i.id];
    expect(seen.cards).toHaveLength(2);
    expect(seen.missing).toEqual(["Hana Manager"]);

    // Changing your own replaces it; a later change to the role's list doesn't touch this interview.
    await saveScorecardItems(w.hm, w.roleId, "Something else");
    expect((await saveScorecard(w.pat, i.id, card({ recommendation: "strong_yes" }), i.after)).ok).toBe(true);
    const rows = await getDb().select().from(interviewScorecard).where(eq(interviewScorecard.userId, w.patId));
    expect(rows).toHaveLength(1);
    expect(rows[0].recommendation).toBe("strong_yes");
    expect(rows[0].ratings).toEqual([
      { item: "Musicianship", rating: 3 },
      { item: "Teamwork", rating: null },
    ]);

    const events = (await auditEvents()).filter((e) => e.action === "scorecard.submitted");
    expect(events.length).toBeGreaterThan(0);
    expect(JSON.stringify(events.map((e) => e.details))).not.toMatch(/Played well|Musicianship/);
  });

  it("uses a template's list when the interview started from one, and needs none when the list is empty", async () => {
    const w = await world();
    const saved = await saveInterviewTemplate(w.hm, null, { name: "Music", typeId: "phone", lengthMinutes: 60, interviewerIds: [], scorecardItems: "Sight reading" });
    expect(saved.ok, JSON.stringify(saved)).toBe(true);
    const [t] = (await getInterviewTemplates(w.hm)).templates;
    expect(t.scorecardItems).toEqual(["Sight reading"]);
    const i = await book(w, { templateId: t.id });
    expect((await listScorecards(w.pat, w.sam, i.after))[i.id].items).toEqual(["Sight reading"]);
  });

  it("asks for nothing without a list, and only role managers edit it", async () => {
    const w = await world();
    const i = await book(w);
    expect(await listMyScorecardAsks(w.pat, i.after)).toEqual([]);
    expect(await listScorecards(w.hm, w.sam, i.after)).toEqual({});
    expect(await saveScorecardItems(w.pat, w.roleId, "Mine")).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await saveScorecardItems(w.hm, w.roleId, "a\nb\nc\nd\ne\nf\ng\nh\ni")).ok).toBe(false);
  });

  it("never reaches candidate emails, the candidate's page or committee share links", async () => {
    const w = await world();
    await saveScorecardItems(w.hm, w.roleId, "Zebra handling");
    const i = await book(w);
    expect((await saveScorecard(w.pat, i.id, card({ comment: "Zebra comment", ratings: [{ item: "Zebra handling", rating: 4 }] }), i.after)).ok).toBe(true);

    const link = await createShareLink(w.hm, w.roleId, { label: "Committee", applicationIds: [w.sam] });
    if (!link.ok) throw new Error(link.error.message);
    const opened = await openShareLink(link.data.token, null);
    if (opened.kind !== "open") throw new Error("not open");
    const named = await nameViewer({ kind: "pending", linkId: opened.linkId }, "Ruth Elder");
    if (!named.ok) throw new Error(named.message);
    const holder = { kind: "link" as const, shareLinkId: opened.linkId, viewerId: named.viewerId };

    const seen = JSON.stringify([
      await readEmails(),
      await getDb().transaction((tx) => applicantInterviewsTx(tx, w.sam, new Date())),
      await getReviewList(holder),
      await getReviewCandidate(holder, w.sam),
    ]);
    expect(seen).toContain("Sam Rivera");
    expect(seen).not.toMatch(/zebra|scorecard/i);
  });

  it("is not read by anything that writes to a candidate or a calendar", () => {
    const files = (path: string): string[] => (statSync(path).isDirectory() ? readdirSync(path).flatMap((n) => files(join(path, n))) : [path]);
    const outward = ["app/(apply)", "app/(review)", "data/comms", "data/platform", "data/access/applicant.ts", "data/access/applicant-cookie.ts", "data/access/applicant-link-email.ts", "data/access/applicant-gate.ts", "data/access/applicant-page.ts", "data/access/applicant-calendar.ts", "data/access/applicant-link-again.ts", "data/access/review.ts", "data/access/interviews.ts", "data/access/interview-refusals.ts", "data/access/interview-calendar-state.ts", "data/access/interview-schedule-data.ts", "data/access/interview-invites.ts", "data/access/interview-google-events.ts", "data/access/interview-book.ts", "data/access/interview-change.ts", "data/access/interview-cancel.ts", "data/access/interview-card.ts", "data/access/interview-google-sync.ts"].flatMap(files);
    expect(outward.length).toBeGreaterThan(10);
    expect(outward.filter((f) => /scorecard/i.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});
