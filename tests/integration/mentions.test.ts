import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { eq } from "drizzle-orm";
import { type UserActor } from "@/data/access";
import { setMentionEmails, getAlertSettings } from "@/data/access/applicant-alerts";
import { getApplication } from "@/data/access/candidates";
import { listMyMentions, markMentionsSeen, sendMentionEmails } from "@/data/access/mentions";
import { editNote, replyToNote, writeNote } from "@/data/access/notes";
import { listNotesToWrite } from "@/data/access/needs-you";
import { addToOtherRole } from "@/data/access/other-role";
import { saveRoleTeam } from "@/data/access/role-team";
import { user } from "@/data/core/schema";
import { note, noteMention } from "@/data/hiring/schema";
import { matchPeople, mentionedIds, mentionQuery, mentionsName } from "@/data/hiring/mention-text";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import * as email from "@/data/platform/email";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

/** Epic 16 story 7: replies to notes, and @mentions. */

let admin: UserActor, hm: UserActor, chad: UserActor, dana: UserActor;
let roleId: string, sam: string;
let send: MockInstance<typeof email.sendEmail>;
let tasks: AfterResponseTask[];

beforeEach(async () => {
  await resetDatabase();
  vi.stubEnv("BETTER_AUTH_URL", "https://hire.example.org");
  admin = actorFor(await addUser({ email: "a@example.org", name: "Ada Admin", appRole: "admin" }));
  hm = actorFor(await addUser({ email: "h@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  chad = actorFor(await addUser({ email: "c@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  dana = actorFor(await addUser({ email: "d@example.org", name: "Dana Deacon", appRole: "interviewer" }));
  roleId = (await openRole(hm, "Youth Pastor")).id;
  sam = await addCandidateOk(hm, roleId, { name: "Sam Rivera", email: "sam@example.com" });
  send = vi.spyOn(email, "sendEmail").mockResolvedValue({ id: "x" });
  tasks = [];
  setAfterResponseForTests((task) => tasks.push(task));
});
afterEach(() => {
  setAfterResponseForTests(null);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const ok = async <T>(result: Promise<{ ok: true; data: T } | { ok: false; error: unknown }>) => {
  const r = await result;
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.data;
};
/** Runs the queued sends and returns who they went to. */
async function sent() {
  send.mockClear();
  for (const task of tasks.splice(0)) await task();
  return send.mock.calls.map(([m]) => m.to).sort();
}
const rows = () => getDb().select().from(noteMention);

describe("replies", () => {
  it("sit under their note, one level deep, and only their author edits them", async () => {
    const { noteId } = await ok(writeNote(hm, sam, { body: "Strong interview" }));
    const reply = await ok(replyToNote(chad, noteId, { body: "Agreed" }));
    expect(await replyToNote(hm, reply.noteId, { body: "Deeper" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    const profile = (await getApplication(hm, sam))!;
    expect(profile.notes.find((n) => n.id === reply.noteId)).toMatchObject({ parentId: noteId, authorName: "Chad Interviewer", body: "Agreed" });
    expect(await editNote(hm, reply.noteId, { body: "Rewritten" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await editNote(chad, reply.noteId, { body: "Agreed fully" })).toMatchObject({ ok: true });
  });

  it("do not count as the replier's own note on the candidate", async () => {
    const { noteId } = await ok(writeNote(hm, sam, { body: "Strong interview" }));
    await ok(replyToNote(chad, noteId, { body: "Agreed" }));
    // No crash and no owed note is cleared by a reply alone.
    expect(await listNotesToWrite(chad)).toEqual([]);
  });

  it("go with their note to another role, notifying nobody, and editing a copy does not notify again", async () => {
    const { noteId } = await ok(writeNote(hm, sam, { body: "Ask @Chad Interviewer", mentions: [chad.userId] }));
    await ok(replyToNote(chad, noteId, { body: "Will do, @Dana Deacon", mentions: [dana.userId] }));
    await sent();
    const other = (await openRole(hm, "Music Director")).id;
    const added = await ok(addToOtherRole(hm, sam, { roleId: other, reason: "Also fits", files: false, answers: false, notes: true, endOriginal: false }));
    expect(tasks).toEqual([]);
    const copies = (await getApplication(hm, added.applicationId))!.notes;
    const top = copies.find((n) => !n.parentId)!;
    expect(copies.find((n) => n.parentId)).toMatchObject({ parentId: top.id, body: "Will do, @Dana Deacon" });
    await ok(editNote(hm, top.id, { body: "Ask @Chad Interviewer today", mentions: [chad.userId] }));
    expect(await sent()).toEqual([]);
  });
});

describe("mentions", () => {
  it("emails each person once with who, candidate, role and link, never the note's text", async () => {
    const { noteId } = await ok(writeNote(hm, sam, { body: "Salary worry, @Chad Interviewer and @Hana Manager", mentions: [chad.userId, hm.userId] }));
    expect(await sent()).toEqual(["c@example.org"]);
    const message = send.mock.calls[0][0];
    expect(message.subject).toBe("Hana Manager mentioned you in a note");
    expect(message.text).toContain("Hana Manager mentioned you in a note about Sam Rivera (Youth Pastor).");
    expect(message.text).toContain(`https://hire.example.org/roles/${roleId}/applications/${sam}?tab=activity&note=${noteId}`);
    expect(JSON.stringify(message)).not.toContain("Salary");
    expect(message.idempotencyKey).toBe(`mention:${noteId}:${chad.userId}`);
    expect((await rows()).map((r) => r.userId)).toEqual([chad.userId]);
    const created = (await auditEvents()).find((e) => e.action === "note.created")!;
    expect(created.details).toEqual({ applicationId: sam, roleId, mentionedUserIds: [chad.userId] });
    expect(JSON.stringify(await auditEvents())).not.toContain("Salary");
  });

  it("editing notifies only the newly added", async () => {
    const { noteId } = await ok(writeNote(hm, sam, { body: "@Chad Interviewer see this", mentions: [chad.userId] }));
    await sent();
    await ok(editNote(hm, noteId, { body: "@Chad Interviewer see this, @Dana Deacon too", mentions: [chad.userId, dana.userId] }));
    expect(await sent()).toEqual(["d@example.org"]);
    await ok(editNote(hm, noteId, { body: "Nobody", mentions: [] }));
    await ok(editNote(hm, noteId, { body: "@Chad Interviewer again", mentions: [chad.userId] }));
    expect(await sent()).toEqual([]);
  });

  it("offers and accepts only those who may see a limited role", async () => {
    await ok(saveRoleTeam(admin, roleId, { leadId: hm.userId, memberIds: [dana.userId], limited: true }));
    expect((await getApplication(hm, sam))!.mentionable.map((p) => p.name)).toEqual(["Ada Admin", "Dana Deacon"]);
    expect(await writeNote(hm, sam, { body: "@Chad Interviewer", mentions: [chad.userId] })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await getDb().select().from(note)).toEqual([]);
    const { noteId } = await ok(writeNote(hm, sam, { body: "Private" }));
    expect(await replyToNote(chad, noteId, { body: "Let me in" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await editNote(hm, noteId, { body: "Private @Chad Interviewer", mentions: [chad.userId] })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await sent()).toEqual([]);
  });

  it("does not email or list someone who has since lost sight of the role", async () => {
    const { noteId } = await ok(writeNote(hm, sam, { body: "@Chad Interviewer", mentions: [chad.userId] }));
    await ok(saveRoleTeam(admin, roleId, { leadId: hm.userId, memberIds: [], limited: true }));
    tasks = [];
    await sendMentionEmails(noteId, [chad.userId]);
    expect(send).not.toHaveBeenCalled();
    expect(await listMyMentions(chad)).toEqual([]);
  });

  it("stays in the list until the person opens the candidate", async () => {
    await ok(writeNote(hm, sam, { body: "@Chad Interviewer", mentions: [chad.userId] }));
    expect(await listMyMentions(chad)).toEqual([expect.objectContaining({ applicationId: sam, candidateName: "Sam Rivera", authorName: "Hana Manager" })]);
    expect((await getApplication(chad, sam))!.unseenMention).toBe(true);
    await markMentionsSeen(chad, sam);
    expect(await listMyMentions(chad)).toEqual([]);
    expect((await getApplication(chad, sam))!.unseenMention).toBe(false);
  });

  it("respects the person's switch, and a failed send leaves the note saved", async () => {
    expect((await getAlertSettings(chad)).mentions).toBe(true);
    await ok(setMentionEmails(chad, false));
    await ok(writeNote(hm, sam, { body: "@Chad Interviewer", mentions: [chad.userId] }));
    expect(await sent()).toEqual([]);
    expect(await listMyMentions(chad)).toHaveLength(1);
    await getDb().update(user).set({ mentionEmails: true }).where(eq(user.id, chad.userId));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    send.mockRejectedValue(new Error("refused c@example.org Sam Rivera"));
    await ok(writeNote(hm, sam, { body: "@Chad Interviewer again", mentions: [chad.userId] }));
    for (const task of tasks.splice(0)) await task();
    expect(JSON.stringify(log.mock.calls)).not.toContain("Sam Rivera");
  });
});

describe("mention text", () => {
  const people = [
    { userId: "1", name: "Ann Lee" },
    { userId: "2", name: "Ann Leeson" },
    { userId: "3", name: "Ann Lee" },
  ];

  it("matches whole names only, and one of two namesakes unless picked", () => {
    expect(mentionsName("hi @Ann Leeson", "Ann Lee")).toBe(false);
    expect(mentionsName("hi @ann lee, ok", "Ann Lee")).toBe(true);
    expect(mentionsName("mail bob@Ann Lee", "Ann Lee")).toBe(false);
    expect(mentionedIds("@Ann Lee", people, new Set())).toEqual(["1"]);
    expect(mentionedIds("@Ann Lee", people, new Set(["3"]))).toEqual(["3"]);
  });

  it("reads the @ being typed", () => {
    expect(mentionQuery("see @an", 7)).toEqual({ start: 4, query: "an" });
    expect(mentionQuery("me@example", 10)).toBeNull();
    expect(matchPeople(people, "lees").map((p) => p.userId)).toEqual(["2"]);
  });
});
