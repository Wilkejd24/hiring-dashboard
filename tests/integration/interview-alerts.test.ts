import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it } from "vitest";
import { archiveCandidate } from "@/data/access/candidates";
import { dismissInterviewAlert, listInterviewAlerts } from "@/data/access/interview-alerts";
import { calendarConnection, interview, interviewInterviewer } from "@/data/hiring/schema";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase } from "./helpers";

/** Epic 14, story 14.4 (E14-REQ-31, INV-9): the calendar alerts on Needs you and Dismiss. Every person is made up. */

const NOW = new Date();

async function world() {
  const hmRow = await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" });
  const pat = await addUser({ email: "pat@example.org", name: "Pat Panel", appRole: "interviewer" });
  const hm = actorFor(hmRow);
  const role = await openRole(hm, "Organist");
  return { hm, hmId: hmRow.id, pat, role };
}

async function interviewFor(applicationId: string, scheduledBy: string, over: Record<string, unknown> = {}) {
  const id = uuidv7();
  await ownerDb().insert(interview).values({
    id, applicationId, title: "Phone screen", status: "scheduled", startsAt: new Date(NOW.getTime() + 86_400_000), lengthMinutes: 60, placeKind: "meet",
    meetUrl: "https://meet.google.com/abc-defg-hij", via: "google", icalUid: `${id}@google.com`, scheduledBy, ...over,
  } as typeof interview.$inferInsert);
  await ownerDb().insert(interviewInterviewer).values({ interviewId: id, userId: scheduledBy });
  return id;
}

async function connection(userId: string, status: "connected" | "reconnect_needed") {
  await ownerDb().execute(sql`TRUNCATE TABLE "calendar_connection"`);
  await ownerDb().insert(calendarConnection).values({
    id: uuidv7(), provider: "google", googleEmail: "cal@gmail.example", scopes: "x", refreshTokenSealed: Buffer.from("x"), status,
    reconnectNeededAt: status === "reconnect_needed" ? NOW : null, connectedBy: userId, connectedAt: NOW,
  });
}

describe("story 14.4: calendar alerts", () => {
  beforeEach(resetDatabase);

  it("E14-REQ-31 reconnect: only while the connection needs it", async () => {
    const { hm, hmId } = await world();
    expect((await listInterviewAlerts(hm)).reconnectNeeded).toBe(false);
    await connection(hmId, "connected");
    expect((await listInterviewAlerts(hm)).reconnectNeeded).toBe(false);
    await connection(hmId, "reconnect_needed");
    expect((await listInterviewAlerts(hm)).reconnectNeeded).toBe(true);
  });

  it("E14-REQ-31 changed: lists moved and cancelled, not dismissed, not archived; Dismiss hides one and audits ids only", async () => {
    const { hm, hmId, role } = await world();
    const moved = await addCandidateOk(hm, role.id, { name: "Moved Person", email: "moved@example.org" });
    const cancelled = await addCandidateOk(hm, role.id, { name: "Cancelled Person", email: "cancelled@example.org" });
    const archived = await addCandidateOk(hm, role.id, { name: "Archived Person", email: "archived@example.org" });
    const quiet = await addCandidateOk(hm, role.id, { name: "Quiet Person", email: "quiet@example.org" });
    const movedId = await interviewFor(moved, hmId, { googleChange: "moved", googleChangeAt: new Date(NOW.getTime() - 2000) });
    const cancelledId = await interviewFor(cancelled, hmId, { googleChange: "cancelled", googleChangeAt: new Date(NOW.getTime() - 1000), status: "cancelled", cancelledAt: NOW });
    await interviewFor(archived, hmId, { googleChange: "moved", googleChangeAt: NOW });
    await interviewFor(quiet, hmId);
    expect(await archiveCandidate(hm, archived)).toMatchObject({ ok: true });
    const alerts = await listInterviewAlerts(hm);
    expect(alerts.changes.map((c) => [c.name, c.change, c.roleTitle])).toEqual([
      ["Moved Person", "moved", "Organist"],
      ["Cancelled Person", "cancelled", "Organist"],
    ]);
    expect(alerts.changes[0].startsAt).toBeInstanceOf(Date);

    expect(await dismissInterviewAlert(hm, movedId)).toMatchObject({ ok: true });
    expect((await listInterviewAlerts(hm)).changes.map((c) => c.name)).toEqual(["Cancelled Person"]);
    // Dismissing twice, or an interview with no alert, finds nothing.
    expect(await dismissInterviewAlert(hm, movedId)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await dismissInterviewAlert(hm, "not-an-id")).toMatchObject({ ok: false, error: { code: "not_found" } });
    const [row] = await ownerDb().select().from(interview).where(eq(interview.id, movedId));
    expect(row.googleChangeDismissedAt).toBeInstanceOf(Date);
    expect((await listInterviewAlerts(hm)).changes.map((c) => c.name)).toEqual(["Cancelled Person"]);
    expect(cancelledId).toBeTruthy();

    const events = (await auditEvents()).filter((e) => e.action === "interview.alert_dismissed" && e.outcome === "allowed");
    expect(events).toHaveLength(1);
    expect(events[0].details).toMatchObject({ interviewId: movedId, applicationId: moved });
    for (const e of (await auditEvents()).filter((x) => x.action.startsWith("interview_alerts") || x.action === "interview.alert_dismissed")) {
      expect(nonIdDetails(e.details as Record<string, unknown>, new Set(["manager", "candidate.manage"]))).toEqual([]);
      expect(JSON.stringify(e.details)).not.toMatch(/Person|@/);
    }
  });

  it("a new move after a dismissal shows again once the dismissal is cleared (story 14.3 clears it)", async () => {
    const { hm, hmId, role } = await world();
    const id = await addCandidateOk(hm, role.id, { name: "Again Person", email: "again@example.org" });
    const interviewId = await interviewFor(id, hmId, { googleChange: "moved", googleChangeAt: NOW, googleChangeDismissedAt: NOW });
    expect((await listInterviewAlerts(hm)).changes).toHaveLength(0);
    await ownerDb().update(interview).set({ googleChangeDismissedAt: null }).where(eq(interview.id, interviewId));
    expect((await listInterviewAlerts(hm)).changes).toHaveLength(1);
  });

  it("needs candidate.manage: an interviewer is refused, and the refusal is recorded", async () => {
    const { pat, hmId, role, hm } = await world();
    const id = await addCandidateOk(hm, role.id, { name: "Guarded Person", email: "guarded@example.org" });
    const interviewId = await interviewFor(id, hmId, { googleChange: "moved", googleChangeAt: NOW });
    await expect(listInterviewAlerts(actorFor(pat))).rejects.toMatchObject({ code: "forbidden" });
    expect(await dismissInterviewAlert(actorFor(pat), interviewId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const [row] = await ownerDb().select().from(interview).where(eq(interview.id, interviewId));
    expect(row.googleChangeDismissedAt).toBeNull();
    expect((await auditEvents()).filter((e) => e.outcome === "refused" && e.action === "interview.alert_dismissed")).toHaveLength(1);
  });
});
