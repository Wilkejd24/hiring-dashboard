import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { UserActor } from "@/data/access";
import { deleteCandidate } from "@/data/access/candidates";
import { saveRoleTeam } from "@/data/access/role-team";
import { getRole } from "@/data/access/roles";
import { getToday, getTodayContact, setLater } from "@/data/access/today";
import { writeNote } from "@/data/access/notes";
import { setRating } from "@/data/access/moves";
import { todayLater } from "@/data/hiring/schema";
import { nextMorning, todayRows, visibleInputs, type RowInput } from "@/data/hiring/today";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

/** Story 18.1: Today, the staff home. Every person is made up. */

let admin: UserActor, hm: UserActor, interviewer: UserActor;
let roleId: string;

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "a@example.org", name: "Ada Admin", appRole: "admin" }));
  hm = actorFor(await addUser({ email: "h@example.org", name: "Hal Manager" }));
  interviewer = actorFor(await addUser({ email: "i@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
  roleId = (await openRole(admin, "Worship Director")).id;
});

const line = (over: Partial<RowInput> & { id: string; kind: RowInput["kind"] }): RowInput => ({
  person: { applicationId: over.id, roleId: "r", name: over.id },
  mine: false,
  subjectId: over.id,
  since: null,
  sentence: over.kind,
  detail: "",
  actions: [],
  ...over,
});

describe("rows", () => {
  it("merges a person's items into one row, own roles first, then the most urgent", () => {
    const rows = todayRows([line({ id: "a", kind: "mention" }), line({ id: "b", kind: "time_requested" }), line({ id: "a", kind: "new_reply" }), line({ id: "c", kind: "task_due", mine: true })]);
    expect(rows.map((r) => [r.key, r.lines.map((l) => l.kind)])).toEqual([
      ["c", ["task_due"]],
      ["b", ["time_requested"]],
      ["a", ["new_reply", "mention"]],
    ]);
  });

  it("brings a put-off row back for something newer or of another kind, and in the morning", () => {
    const hiddenAt = new Date("2026-12-22T20:00:00Z");
    const record = { kind: "new_reply", subjectId: "a", hiddenAt, until: nextMorning(hiddenAt) };
    const old = line({ id: "a", kind: "new_reply", since: new Date("2026-12-22T19:00:00Z") });
    const later = new Date("2026-12-22T22:00:00Z");
    expect(visibleInputs([old], [record], later)).toEqual([]);
    expect(visibleInputs([{ ...old, since: new Date("2026-12-22T21:00:00Z") }], [record], later)).toHaveLength(1);
    expect(visibleInputs([old, line({ id: "a", kind: "mention" })], [record], later)).toHaveLength(2);
    expect(visibleInputs([old], [record], record.until)).toHaveLength(1);
  });

  it("calls the next morning 5:00 church time", () => {
    // 2:00 PM and 2:00 AM Central on December 22.
    expect(nextMorning(new Date("2026-12-22T20:00:00Z")).toISOString()).toBe("2026-12-23T11:00:00.000Z");
    expect(nextMorning(new Date("2026-12-22T08:00:00Z")).toISOString()).toBe("2026-12-22T11:00:00.000Z");
  });
});

describe("Today", () => {
  it("counts new applicants per role and shows the role with its stages, writing one event with counts only", async () => {
    const one = await addCandidateOk(admin, roleId, { name: "Nia New", email: "nia@example.com" });
    await addCandidateOk(admin, roleId, { name: "Raj Rated", email: "raj@example.com" });
    const two = await addCandidateOk(admin, roleId, { name: "Sol Seen", email: "sol@example.com" });
    expect((await writeNote(hm, two, { body: "Read" })).ok).toBe(true);
    expect((await setRating(hm, one, { rating: null })).ok).toBe(true);
    const data = await getToday(hm);
    expect(data.newByRole).toMatchObject([{ roleId, title: "Worship Director", count: 2 }]);
    expect(data.roles).toMatchObject([{ roleId, active: 3, newThisWeek: 3 }]);
    expect(data.roles[0]!.stages[0]).toMatchObject({ count: 3 });
    expect(data.waiting).toEqual([]);
    const events = (await auditEvents()).filter((e) => e.action === "today.listed");
    expect(events).toHaveLength(1);
    expect(events[0]!.details).toEqual({ waitingCount: 0, interviewCount: 0, newCount: 2, quietCount: 0, roleCount: 1 });
  });

  it("lists people not contacted in 14 days, without changing the role page's rules", async () => {
    const sam = await addCandidateOk(admin, roleId, { name: "Sam Quiet", email: "sam@example.com" });
    const later = new Date(Date.now() + 20 * 86_400_000);
    expect((await getToday(hm, later)).quiet).toEqual([{ applicationId: sam, name: "Sam Quiet", roleTitle: "Worship Director", hasEmail: true }]);
    expect((await getRole(hm, roleId, later))!.needsYou[sam]!.map((r) => r.key)).toContain("no_reply");
  });

  it("gives an interviewer no manager items and no contact details", async () => {
    const sam = await addCandidateOk(admin, roleId, { name: "Sam Rivera", email: "sam@example.com" });
    const data = await getToday(interviewer, new Date(Date.now() + 20 * 86_400_000));
    expect(data).toMatchObject({ waiting: [], newByRole: [], quiet: [], extras: [], canMessage: false });
    expect(await getTodayContact(interviewer, sam)).toMatchObject({ name: "Sam Rivera", email: "", phone: "" });
    expect(await getTodayContact(hm, sam)).toMatchObject({ email: "sam@example.com" });
  });

  it("keeps Later to one user, undoes it, and drops it when the application is deleted", async () => {
    const sam = await addCandidateOk(admin, roleId, { name: "Sam Rivera", email: "sam@example.com" });
    const input = { subject: "application" as const, id: sam, kinds: ["new_reply" as const, "new_reply" as const] };
    expect(await setLater(hm, input, false)).toMatchObject({ ok: true });
    expect(await setLater(hm, input, false)).toMatchObject({ ok: true });
    expect(await setLater(admin, input, false)).toMatchObject({ ok: true });
    expect(await getDb().select().from(todayLater)).toHaveLength(2);
    expect(await setLater(hm, input, true)).toMatchObject({ ok: true });
    expect((await getDb().select().from(todayLater)).map((r) => r.userId)).toEqual([admin.userId]);
    expect(await setLater(hm, { subject: "user", id: admin.userId, kinds: ["calendar_reconnect"] }, false)).toMatchObject({ ok: false });
    expect(await deleteCandidate(admin, sam, { confirmName: "Sam Rivera" })).toMatchObject({ ok: true });
    expect(await getDb().select().from(todayLater).where(eq(todayLater.subjectId, sam))).toEqual([]);
  });

  it("refuses Later and the dialog read on a limited role to someone outside it", async () => {
    const sam = await addCandidateOk(admin, roleId, { name: "Sam Rivera", email: "sam@example.com" });
    expect(await saveRoleTeam(admin, roleId, { leadId: admin.userId, memberIds: [], limited: true })).toMatchObject({ ok: true });
    expect(await setLater(hm, { subject: "application", id: sam, kinds: ["new_reply"] }, false)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    await expect(getTodayContact(hm, sam)).rejects.toThrow();
    const data = await getToday(hm);
    expect(data.roles).toEqual([]);
    expect(data.newByRole).toEqual([]);
  });
});
