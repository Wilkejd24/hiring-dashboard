// Story 19.8: Today's number is counted without Home's full read, and must equal it. Every person is made up.
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it } from "vitest";
import type { UserActor } from "@/data/access";
import { writeNote } from "@/data/access/notes";
import { recordHire } from "@/data/access/moves";
import { addOnboardingTask, startOnboarding } from "@/data/access/onboarding";
import { saveRoleTeam } from "@/data/access/role-team";
import { countTodayForMenu, getToday, setLater } from "@/data/access/today";
import { message, messageReply } from "@/data/comms/schema";
import { needsYouTotal } from "@/data/hiring/needs-you-total";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import * as s from "@/data/hiring/schema";
import { todayKinds, type TodayRow } from "@/data/hiring/today";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, openRole, ownerDb, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let admin: UserActor, hm: UserActor, ivy: UserActor;
let now: Date;

const unwrap = <T>(r: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!r.ok) throw new Error(r.error.message);
  return r.data;
};
const ago = (ms: number) => new Date(now.getTime() - ms);
const ahead = (ms: number) => new Date(now.getTime() + ms);

let n = 0;
/** A candidate with a note already, so they are not also "new". */
async function seen(roleId: string, name: string) {
  const id = await addCandidateOk(admin, roleId, { name, email: `p${n++}@example.com` });
  unwrap(await writeNote(admin, id, { body: "Read" }));
  return id;
}

async function interviewFor(applicationId: string, interviewers: UserActor[], over: Partial<typeof s.interview.$inferInsert>) {
  const id = uuidv7();
  await ownerDb().insert(s.interview).values({
    id, applicationId, title: "Phone screen", status: "scheduled", lengthMinutes: 60, placeKind: "meet", meetUrl: "https://meet.google.com/abc-defg-hij",
    via: "google", icalUid: `${id}@google.com`, scheduledBy: admin.userId, ...over,
  } as typeof s.interview.$inferInsert);
  if (interviewers.length) await ownerDb().insert(s.interviewInterviewer).values(interviewers.map((u) => ({ interviewId: id, userId: u.userId })));
}
const offered = { status: "offered", via: null, icalUid: null, meetUrl: null, offerMode: "open" } as const;
const requested = () => ({ status: "requested", via: null, icalUid: null, meetUrl: null, offerMode: "open", offeredAt: ago(2 * DAY), requestedAt: ago(HOUR), requestedStartsAt: ahead(3 * DAY) }) as const;

async function mail(applicationId: string, over: Partial<typeof message.$inferInsert>) {
  const id = uuidv7();
  await ownerDb().insert(message).values({ id, applicationId, kind: "update", toEmail: "p@example.com", subject: "Hello", body: "Hello", idempotencyKey: id, sentBy: admin.userId, ...over } as typeof message.$inferInsert);
}

const decide = (applicationId: string) => ownerDb().update(s.application).set({ outcome: "declined", decidedAt: ago(HOUR), outcomeReason: "Not a fit" }).where(eq(s.application.id, applicationId));

/** One of everything "Needs you today" can show. */
async function everything() {
  const role = (await openRole(admin, "Worship Director")).id;
  await ownerDb().update(s.role).set({ scorecardItems: ["Fit"] }).where(eq(s.role.id, role));
  for (const name of ["Nia New", "Raj New"]) await addCandidateOk(admin, role, { name, email: `${name.slice(0, 3)}@example.com` });
  const other = (await openRole(admin, "Youth Pastor")).id;
  await addCandidateOk(admin, other, { name: "Ola New", email: "ola@example.com" });

  const replied = await seen(role, "Rae Replied");
  await ownerDb().insert(messageReply).values({ id: uuidv7(), applicationId: replied, providerEmailId: uuidv7(), fromEmail: "rae@example.com", subject: "Re: Hello", body: "Yes", receivedAt: ago(HOUR) });
  await mail(await seen(role, "Bo Bounced"), { status: "sent", sentAt: ago(2 * HOUR), delivery: "bounced", deliveryAt: ago(HOUR) });
  await mail(await seen(role, "Fi Failed"), { status: "failed", failure: "refused" });
  await mail(await seen(role, "Hal Held"), { status: "scheduled", sendAfter: ago(HOUR), scheduledFor: ago(HOUR), heldReason: "address_changed" });
  const stepped = await seen(role, "Sid Step");
  await ownerDb().insert(s.candidateStep).values({ id: uuidv7(), applicationId: stepped, stepId: uuidv7(), kind: "questionnaire", status: "completed", sentAt: ago(DAY), completedAt: ahead(HOUR) });
  const voted = await seen(role, "Vi Voted");
  await ownerDb().insert(s.applicationVote).values({ id: uuidv7(), applicationId: voted, body: "consistory", outcome: "approved", decidedOn: "2026-01-05", recordedBy: admin.userId });
  await decide(await seen(role, "Dee Declined"));
  // More than three not told in one role are one line.
  for (const name of ["Ann", "Ben", "Cal", "Dot"]) await decide(await seen(other, `${name} Untold`));

  await interviewFor(await seen(role, "Nan None"), [hm], { ...offered, offeredAt: ago(DAY), noneWorkAt: ago(HOUR) });
  await interviewFor(await seen(role, "Pat Unpicked"), [hm], { ...offered, offeredAt: ago(10 * DAY) });
  await interviewFor(await seen(role, "Quin Asked"), [admin], requested());
  // Two interviewers: each is asked whether they can make it.
  await interviewFor(await seen(role, "Ari Answer"), [admin, hm], requested());
  await interviewFor(await seen(role, "Mo Moved"), [hm], { startsAt: ahead(2 * DAY), googleChange: "moved", googleChangeAt: ago(HOUR) });
  await ownerDb().insert(s.calendarConnection).values({ id: uuidv7(), provider: "google", googleEmail: "cal@example.org", scopes: "x", refreshTokenSealed: Buffer.from("x"), status: "reconnect_needed", reconnectNeededAt: ago(HOUR), connectedBy: admin.userId, connectedAt: ago(DAY) });
  // Ended yesterday: a scorecard and a note are owed, on one row.
  await interviewFor(await seen(role, "Cy Card"), [hm, ivy], { startsAt: ago(DAY) });
  await interviewFor(await seen(role, "Tia Today"), [admin, hm], { startsAt: now });
  const mentioned = await seen(role, "Max Mentioned");
  unwrap(await writeNote(admin, mentioned, { body: "@Hal Manager and @Ivy Interviewer?", mentions: [hm.userId, ivy.userId] }));
  unwrap(await writeNote(hm, mentioned, { body: "@Ada Admin yes", mentions: [admin.userId] }));
  // A second thing on a row that already has one.
  unwrap(await writeNote(hm, replied, { body: "@Ada Admin see this", mentions: [admin.userId] }));

  const hired = await seen(role, "Nell Newhire");
  unwrap(await recordHire(admin, hired, { reason: "Vote", startDate: HIRE_START }));
  unwrap(await startOnboarding(admin, hired, { templateId: STARTER_TEMPLATE_ID }));
  unwrap(await addOnboardingTask(admin, hired, { title: "Hand over the keys", dueDate: "2026-01-05", assigneeKind: "hiring_manager" }));
  await ownerDb().update(s.onboarding).set({ startDate: HIRE_START });
  const [onboarding] = await getDb().select().from(s.onboarding);
  await ownerDb().insert(s.onboardingAnswer).values({ onboardingId: onboarding!.id, question: "before", body: "Excited", answeredAt: ago(HOUR) });

  const closed = (await openRole(admin, "Caretaker")).id;
  await decide(await seen(closed, "Fay Filled"));
  await ownerDb().update(s.role).set({ status: "closed", attachmentCount: 0 }).where(eq(s.role.id, closed));
  await ownerDb().insert(s.jobBoardPost).values({ id: uuidv7(), roleId: closed, boardKey: "other", boardName: "Church board", postedOn: "2026-01-01", createdBy: admin.userId });
  return { role, other };
}

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "a@example.org", name: "Ada Admin", appRole: "admin" }));
  hm = actorFor(await addUser({ email: "h@example.org", name: "Hal Manager" }));
  ivy = actorFor(await addUser({ email: "i@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
  now = new Date(Date.now() + 5 * 60_000);
});

/** The count and the full read, for one person at one moment. */
async function agree(who: UserActor, at: Date = now) {
  const full = await getToday(who, at);
  expect(await countTodayForMenu(who, at), who.name).toBe(needsYouTotal(full));
  return full;
}

const subjectOf = (row: TodayRow, subjectId: string) => {
  if (row.person) return { subject: "application" as const, id: row.person.applicationId };
  const kind = row.lines[0]!.kind;
  return { subject: kind === "post_take_down" ? ("job_board_post" as const) : kind === "calendar_reconnect" ? ("user" as const) : ("role" as const), id: subjectId };
};

describe("the number beside Today", () => {
  it("equals Home's, with every kind of row, for each person, now and in three weeks", async () => {
    await everything();
    const full = [await agree(admin), await agree(hm), await agree(ivy)];
    const kinds = new Set(full.flatMap((d) => d.waiting.flatMap((r) => r.lines.map((l) => l.kind))));
    expect(todayKinds.filter((k) => !kinds.has(k))).toEqual([]);
    expect(full[0]!.today.length).toBeGreaterThan(0);
    expect(full[0]!.newByRole).toHaveLength(2);
    expect(full[0]!.waiting.some((r) => r.lines.length > 1)).toBe(true);
    // "Not told": one line for the group, one for the closed role, and two people's own.
    expect(full[0]!.waiting.filter((r) => r.lines[0]!.kind === "not_told").map((r) => r.person !== null).sort()).toEqual([false, false, true, true]);
    for (const who of [admin, hm, ivy]) await agree(who, ahead(21 * DAY));
  });

  it("equals Home's as rows are put off with Later, line by line", async () => {
    await everything();
    for (const who of [admin, hm]) {
      const { waiting } = await agree(who);
      for (const row of waiting) {
        for (const line of row.lines) {
          unwrap(await setLater(who, { ...subjectOf(row, line.subjectId), kinds: [line.kind] }, false, now));
          if (row.lines.length > 1) await agree(who);
        }
      }
      const after = await agree(who);
      expect(after.waiting.length).toBeLessThan(waiting.length);
    }
  }, 240_000);

  it("equals Home's where a role is limited to its team", async () => {
    const { role, other } = await everything();
    for (const id of [role, other]) expect(await saveRoleTeam(admin, id, { leadId: admin.userId, memberIds: [], limited: true })).toMatchObject({ ok: true });
    const full = await agree(hm);
    expect(full.newByRole).toEqual([]);
    await agree(ivy);
    await agree(admin);
  });

  it("equals Home's for a manager on one limited role's team and not the other's, and an interviewer asked into one", async () => {
    const { role, other } = await everything();
    expect(await saveRoleTeam(admin, role, { leadId: admin.userId, memberIds: [hm.userId], limited: true })).toMatchObject({ ok: true });
    expect(await saveRoleTeam(admin, other, { leadId: admin.userId, memberIds: [], limited: true })).toMatchObject({ ok: true });
    const full = await agree(hm);
    expect(full.newByRole.map((r) => r.roleId)).toEqual([role]);
    // Ivy is on neither team: what is left is what they were asked into.
    expect((await agree(ivy)).waiting.length).toBeGreaterThan(0);
    await agree(admin);
    for (const who of [admin, hm, ivy]) await agree(who, ahead(21 * DAY));
  });
});
