import { it } from "vitest";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
const { actorFromSession } = await import("@/src/access");
const { user } = await import("@/src/core/schema");
const { getDb } = await import("@/src/platform/db");
const { createRole, changeRoleStatus, updateRolePublic } = await import("@/src/access/roles");
const { addCandidate } = await import("@/src/access/candidates");
const { moveStage, setRating, declineApplication, recordHire } = await import("@/src/access/moves");
const { writeNote } = await import("@/src/access/notes");
const { recordFeedback, recordVote } = await import("@/src/access/committee");
const { saveWriteup } = await import("@/src/access/writeups");
const { application } = await import("@/src/hiring/schema");

const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
const DAY = 86_400_000;

async function mkUser(email: string, name: string, appRole: any) {
  const now = new Date();
  const [row] = await getDb().insert(user).values({ id: uuidv7(), email, name, appRole, active: true, emailVerified: true, createdAt: now, updatedAt: now }).returning();
  return actorFromSession({ userId: row.id, name: row.name, email: row.email, appRole: row.appRole });
}
const must = <T,>(r: any): T => { if (!r.ok) throw new Error(JSON.stringify(r)); return r.data; };

it("seeds made-up data", async () => {
  const hm = await mkUser("hm@example.org", "Hannah Reyes", "hiring_manager");
  await mkUser("admin@example.org", "Alex Admin", "admin");
  await mkUser("pastor@example.org", "Paul Whitaker", "interviewer");

  async function role(title: string, minors: boolean, open = true) {
    const r = must<any>(await createRole(hm, { title, ministerial: false, worksWithMinors: minors }));
    await updateRolePublic(hm, r.id, { publicDescription: `Join our team as ${title}. We are a growing congregation looking for someone who loves people and serves with joy.`, takesApplications: true });
    if (open) must(await changeRoleStatus(hm, r.id, { to: "open" }));
    const at = (n: string) => r.currentVersion.definition.stages.find((s: any) => s.name === n).id;
    return { ...r, at };
  }
  const youth = await role("Youth Pastor", true);
  const worship = await role("Worship Director", false);
  const office = await role("Office Administrator", false);
  await role("Children's Ministry Coordinator", true, false);

  const people: [string, string, string | null, string | null, number][] = [
    ["Jordan Ellis", "Applied", null, null, 1],
    ["Maya Chen", "Applied", null, null, 0],
    ["Samuel Okafor", "Applied", "maybe", null, 16],
    ["Priya Natarajan", "Interview", "strong", "Great phone screen. Asked thoughtful questions about our small groups.", 9],
    ["Daniel Brooks", "Interview", "great", null, 6],
    ["Rebecca Lindqvist", "Committee review", "top_candidate", "Strong references from two previous churches.", 20],
    ["Marcus Bell", "Committee interview", "strong", null, 25],
    ["Hannah Whitfield", "Committee vote", "top_candidate", "Committee loved her plan for volunteers.", 30],
    ["Tomás García", "Applied", null, null, 2],
    ["Grace Kim", "Interview", "maybe", null, 12],
    ["Oliver Grant", "decline", "maybe", null, 18],
    ["Lena Novak", "Applied", null, null, 3],
  ];
  const ids: Record<string, string> = {};
  for (const [name, stage, rating, note, ago] of people) {
    const [first, last] = name.split(" ");
    const id = must<any>(await addCandidate(hm, youth.id, { name, email: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`.normalize("NFD").replace(/[̀-ͯ]/g, ""), phone: "(555) 010-" + String(1000 + Object.keys(ids).length).slice(1), source: ["Church website", "Referral", "Indeed", "Seminary job board"][Object.keys(ids).length % 4], confirmSamePerson: true })).applicationId;
    ids[name] = id;
    if (rating) await setRating(hm, id, { rating });
    if (note) await writeNote(hm, id, { body: note });
    if (stage === "decline") await declineApplication(hm, id, { reason: "Looking for more youth ministry experience." });
    else if (stage !== "Applied") {
      for (const s of ["Interview", "Committee review", "Committee interview", "Committee vote"]) {
        await moveStage(hm, id, { stageId: youth.at(s), reason: "Moving forward after review." });
        if (s === stage) break;
      }
    }
    await getDb().update(application).set({ createdAt: new Date(Date.now() - ago * DAY) }).where(eq(application.id, id));
  }
  const h = ids["Hannah Whitfield"];
  await saveWriteup(hm, h, { summary: "Hannah has led youth ministry for six years at a church of about 400.", strengths: "Warm with students.\nClear teacher.\nBuilds volunteer teams well.", concerns: "Little budget experience.", questions: "How would Hannah run summer camp?", baseVersion: 0 });
  await recordFeedback(hm, h, { receivedOn: TODAY, source: "Personnel committee chair", body: "The committee liked Hannah's plan for volunteers.\nThey want one more reference." }, new Date());
  await recordVote(hm, h, { body: "committee", outcome: "recommended", decidedOn: TODAY, note: "", correctionReason: "" }, new Date());
  await writeNote(hm, h, { body: "Called her references. Both glowing." });

  for (const [name, stage, rating] of [["Aaron Patel", "Interview", "strong"], ["Bethany Cole", "Applied", null], ["Chris Moreno", "Committee review", "great"], ["Deborah Hughes", "Applied", null], ["Ethan Wright", "Interview", null]] as const) {
    const [f, l] = name.split(" ");
    const id = must<any>(await addCandidate(worship.id ? hm : hm, worship.id, { name, email: `${f.toLowerCase()}.${l.toLowerCase()}@example.com`, source: "Church website", confirmSamePerson: true })).applicationId;
    if (rating) await setRating(hm, id, { rating });
    if (stage !== "Applied") for (const s of ["Interview", "Committee review"]) { await moveStage(hm, id, { stageId: worship.at(s), reason: "Moving forward." }); if (s === stage) break; }
  }
  for (const [name, hire] of [["Fiona Walsh", true], ["George Lin", false], ["Isabel Ortiz", false]] as const) {
    const [f, l] = name.split(" ");
    const id = must<any>(await addCandidate(hm, office.id, { name, email: `${f.toLowerCase()}.${l.toLowerCase()}@example.com`, source: "Referral", confirmSamePerson: true })).applicationId;
    await setRating(hm, id, { rating: "strong" });
    if (hire) {
      for (const s of ["Interview", "Committee review", "Committee interview", "Committee vote", "Consistory vote"]) await moveStage(hm, id, { stageId: office.at(s), reason: "Moving forward." });
      const start = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date(Date.now() + 20 * DAY));
      console.log(JSON.stringify(await recordHire(hm, id, { reason: "Consistory approved.", startDate: start })));
    }
  }
  console.log("SEED", JSON.stringify({ youth: youth.id, worship: worship.id, office: office.id, hannah: h }));
});
