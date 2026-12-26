import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getComparison } from "@/data/access/compare";
import { uploadDocument } from "@/data/access/documents";
import { bookInterview } from "@/data/access/interviews";
import { writeNote } from "@/data/access/notes";
import { saveScorecard, saveScorecardItems } from "@/data/access/scorecards";
import { application, applicationFormAnswer, interview, role } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

/** Story 17.2: two to four candidates side by side. Every person here is made up. */

beforeEach(resetDatabase);

const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const DAY = 86_400_000;

async function world() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const pat = await addUser({ email: "pat@example.org", name: "Pat Panel", appRole: "interviewer" });
  const r = await openRole(hm, "Organist");
  const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: "sam@example.org" });
  const bea = await addCandidateOk(hm, r.id, { name: "Bea Chen", email: "bea@example.org" });
  return { hm, pat: actorFor(pat), patId: pat.id, roleId: r.id, sam, bea };
}

describe("story 17.2: compare", () => {
  it("shows each candidate in the order asked, lines answers up by question and logs each profile", async () => {
    const w = await world();
    await getDb()
      .insert(applicationFormAnswer)
      .values([
        { applicationId: w.sam, content: [{ questionId: "why", label: "Why us?", answer: "The music." }] },
        { applicationId: w.bea, content: [{ questionId: "when", label: "When can you start?", answer: "May" }, { questionId: "why", label: "Why us?", answer: "" }] },
      ]);
    expect((await uploadDocument(w.hm, w.bea, { name: "Bea resume.pdf", bytes: PDF })).ok).toBe(true);
    expect((await writeNote(w.hm, w.sam, { body: "Strong on the phone.", mentions: [] })).ok).toBe(true);

    const found = (await getComparison(w.hm, w.roleId, [w.bea, w.sam]))!;
    expect(found.candidates.map((c) => c.name)).toEqual(["Bea Chen", "Sam Rivera"]);
    expect(found.candidates.map((c) => c.documents.map((d) => d.fileName))).toEqual([["Bea resume.pdf"], []]);
    expect(found.candidates.map((c) => c.notes.map((n) => n.body))).toEqual([[], ["Strong on the phone."]]);
    expect(found.candidates[0].stageName).toBe("Applied");
    expect(found.questions.map((q) => [q.label, q.answers])).toEqual([
      ["When can you start?", ["May", null]],
      ["Why us?", ["", "The music."]],
    ]);
    // Nothing adds the candidates up.
    expect(Object.keys(found.candidates[0]).join()).not.toMatch(/total|rank|score(?!cards)/i);

    const viewed = (await auditEvents()).filter((e) => e.action === "application.viewed");
    expect(viewed.map((e) => e.recordId)).toEqual(expect.arrayContaining([w.sam, w.bea]));
    expect(viewed).toHaveLength(2);
    expect((await getDb().select().from(application)).every((a) => a.firstOpenedAt !== null)).toBe(true);
  });

  it("takes two to four of this role's candidates, and nothing else", async () => {
    const w = await world();
    const other = await openRole(w.hm, "Sexton");
    const stray = await addCandidateOk(w.hm, other.id, { name: "Ola Berg", email: "ola@example.org" });
    expect(await getComparison(w.hm, w.roleId, [w.sam])).toBeNull();
    expect(await getComparison(w.hm, w.roleId, [w.sam, w.sam])).toBeNull();
    expect(await getComparison(w.hm, w.roleId, [w.sam, stray])).toBeNull();
    expect(await getComparison(w.hm, w.roleId, [w.sam, "nonsense"])).toBeNull();
    expect((await auditEvents()).filter((e) => e.action === "application.viewed")).toEqual([]);
  });

  it("keeps the profile's rules for scorecards and for a role limited to its team", async () => {
    const w = await world();
    expect((await saveScorecardItems(w.hm, w.roleId, "Musicianship")).ok).toBe(true);
    const startsAt = new Date(Math.floor(Date.now() / 900_000) * 900_000 + 2 * DAY);
    const booked = await bookInterview(w.hm, w.sam, {
      title: "Panel",
      startsAt: startsAt.toISOString(),
      lengthMinutes: 60,
      placeKind: "in_person",
      place: "1 Example Street",
      note: "",
      interviewerIds: [w.patId],
      mode: "email",
      force: false,
    });
    expect(booked.ok, JSON.stringify(booked)).toBe(true);
    const [meeting] = await getDb().select().from(interview);
    const after = new Date(startsAt.getTime() + DAY);
    const card = { recommendation: "yes", comment: "Played well.", ratings: [{ item: "Musicianship", rating: 3 }] };
    expect((await saveScorecard(w.hm, meeting.id, card, after)).ok).toBe(true);

    const before = (await getComparison(w.pat, w.roleId, [w.sam, w.bea], after))!;
    expect(before.candidates[0].scorecards[0].view).toMatchObject({ cards: [], hidden: true });
    expect(JSON.stringify(before)).not.toContain("Played well");
    expect((await saveScorecard(w.pat, meeting.id, card, after)).ok).toBe(true);
    const seen = (await getComparison(w.pat, w.roleId, [w.sam, w.bea], after))!;
    expect(seen.candidates[0].scorecards[0].view.cards).toHaveLength(2);

    // Limited to its team: an invited interviewer may see only the candidate they interview.
    await getDb().update(role).set({ limitedToTeam: true }).where(eq(role.id, w.roleId));
    await expect(getComparison(w.pat, w.roleId, [w.sam, w.bea])).rejects.toMatchObject({ rule: "limited_role" });
    const refused = (await auditEvents()).filter((e) => e.action === "comparison.viewed" && e.outcome === "refused");
    expect(refused).toHaveLength(1);
  });
});
