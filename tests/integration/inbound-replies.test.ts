// A candidate's reply to an email.

import { eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import {
  recordEmailEvent,
  listReplies,
  listDocuments,
  archiveCandidate,
  applicantViewTx,
  deleteApplicationDataTx,
  replyAddress,
  getDb,
  user,
  actorFor,
  needsReasons,
  addCandidateOk,
  addUser,
  auditEvents,
  clearEmails,
  ownerDb,
  readEmails,
  DOMAIN,
  PDF,
  attachment,
  receive,
  setup,
  written,
  replies,
  outcomes,
  setUpFile,
} from "./inbound-replies-setup";

setUpFile();

describe("reply addresses", () => {
  it("one unguessable address per candidate and sender; the sender's own address while receiving isn't set up", async () => {
    const { hm, sam } = await setup();
    const first = await written(hm, sam);
    expect(first).toMatch(/^r-[a-z2-7]{26}@mail\.example\.org$/);
    expect(await written(hm, sam)).toBe(first);
    vi.stubEnv("RESEND_INBOUND_API_KEY", "");
    expect(await written(hm, sam)).toBe("justin@example.org");
  });
});

describe("a reply", () => {
  it("story 19.1: no copy goes to a sender who has since lost candidate.view", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    await ownerDb().update(user).set({ appRole: "staff" }).where(eq(user.id, hm.userId));
    expect((await receive(address)).answer.status).toBe(200);
    expect((await readEmails()).map((m) => m.to)).not.toContain("justin@example.org");
  });

  it("lands on the profile, emails the sender a copy, shows New reply until opened, and happens once", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    const first = await receive(address.toUpperCase(), { text: "Thursday works.\n<img src=x onerror=alert(1)>" });
    expect(first.answer).toEqual({ status: 200, recorded: true });
    expect((await recordEmailEvent(first.headers, first.body)).status).toBe(200);

    const [copy, ...rest] = await readEmails();
    expect(rest).toEqual([]);
    expect(copy).toMatchObject({ to: "justin@example.org", replyTo: "sam@example.org", subject: "Reply from Sam Rivera: Re: Hello" });
    expect(copy.text).toContain(`Reply in the dashboard: http://localhost:3000/roles/`);
    expect(copy.text).toContain("isn't saved on their profile");
    expect(copy.html).toContain("&lt;img src=x");
    expect(copy.html).not.toContain("<img");
    // The private address never goes to staff: their own answer must not come back as the candidate's.
    expect(`${copy.text}${copy.html}`).not.toContain(address.split("@")[0]);

    const needs = async () => (await needsReasons(hm)).map((x) => x.key);
    expect(await needs()).toContain("new_reply");
    expect((await listReplies(hm, sam, false))[0]).toMatchObject({ isNew: true, otherAddress: false, fromEmail: "sam@example.org" });
    expect(await needs()).toContain("new_reply");
    await listReplies(hm, sam, true);
    expect(await needs()).not.toContain("new_reply");
    expect(await replies()).toHaveLength(1);

    const events = (await auditEvents()).filter((e) => e.action === "message.reply_received");
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events)).not.toMatch(/sam@|Thursday|r-[a-z2-7]{26}/);
  });

  it("leaves the earlier email out of the staff copy and keeps the stored body whole", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    const text = `Thursday works.\n\nOn Tue, Dec 22, 2026 at 9:14 AM Justin Wilke <${address}> wrote:\n\n> Earlier words from us`;
    await receive(address, { text });
    const [copy] = await readEmails();
    expect(copy.text).toContain("Thursday works.");
    expect(`${copy.text}${copy.html}`).toContain("is on the candidate");
    expect(`${copy.text}${copy.html}`).not.toContain("Earlier words from us");
    expect(`${copy.text}${copy.html}`).not.toContain(address.split("@")[0]);
    expect((await replies())[0].body).toBe(text);
  });

  it("never sends the candidate a copy of their reply, or anything else, even when a staff address is theirs", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    // Sam's address on file is changed to the sender's own.
    await ownerDb().execute(sql`update person set email = 'justin@example.org' where email = 'sam@example.org'`);
    await receive(address, {}, { from: "sam@example.org" });
    expect(await readEmails()).toEqual([]);
    expect(await replies()).toHaveLength(1);
    expect((await listReplies(hm, sam, false))[0].isNew).toBe(true);
    // And the ordinary case: one email, to staff only, with nobody copied in.
    await ownerDb().execute(sql`update person set email = 'sam@example.org' where email = 'justin@example.org'`);
    await receive(address);
    const sent = (await readEmails()) as unknown as Record<string, unknown>[];
    expect(sent.map((m) => m.to)).toEqual(["justin@example.org"]);
    expect(Object.keys(sent[0])).not.toEqual(expect.arrayContaining(["cc", "bcc"]));
  });

  it("on a limited role, someone shut out gets no copy or Needs-you item: the lead does, or else an admin", async () => {
    const { role } = await setup();
    const other = actorFor(await addUser({ email: "lee@example.org", name: "Lee Manager", appRole: "hiring_manager" }));
    const app = await addCandidateOk(other, role.id, { name: "Ana Diaz", email: "ana@example.org" });
    const address = await written(other, app);
    await ownerDb().execute(sql`update role set limited_to_team = true where id = ${role.id}`);
    const lead = await addUser({ email: "pat@example.org", name: "Pat Lead", appRole: "hiring_manager" });
    await addUser({ email: "ada@example.org", name: "Ada Admin", appRole: "admin" });
    await ownerDb().execute(sql`update role set hiring_lead_id = ${lead.id} where id = ${role.id}`);

    await receive(address, {}, { from: "ana@example.org" });
    expect((await readEmails()).map((m) => m.to)).toEqual(["pat@example.org"]);
    const needs = (await needsReasons(other)).map((x) => x.key);
    expect(needs).not.toContain("new_reply");

    await clearEmails();
    await ownerDb().execute(sql`update role set hiring_lead_id = null where id = ${role.id}`);
    await receive(address, {}, { from: "ana@example.org" });
    expect((await readEmails()).map((m) => m.to)).toEqual(["ada@example.org"]);

    // Archived, the mail is passed to the same person and never to the shared mailbox.
    await clearEmails();
    const admin = actorFor((await ownerDb().execute<never>(sql`select id, name, email, app_role as "appRole" from "user" where email = 'ada@example.org'`)).rows[0]);
    expect((await archiveCandidate(admin, app)).ok).toBe(true);
    await receive(address, {}, { from: "ana@example.org" });
    expect((await readEmails()).map((m) => m.to)).toEqual(["ada@example.org"]);
  });

  it("is matched by the address, not by who it says it is from, and says when that differs", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    await receive(address, {}, { from: "someone@else.test" });
    expect((await listReplies(hm, sam, false))[0]).toMatchObject({ otherAddress: true });
    // Sam's own address, but not a private one: it isn't put on any profile.
    await receive(`jobs@${DOMAIN}`);
    expect(await replies()).toHaveLength(1);
  });

  it("keeps the files that pass the upload checks, as documents, and names the others", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    const bad = new TextEncoder().encode("MZ not a pdf");
    await receive(address, {
      attachments: [attachment("resume.pdf", PDF), attachment("fake.pdf", bad)],
      bytes: { "https://files.example/resume.pdf": PDF, "https://files.example/fake.pdf": bad },
    });
    const [reply] = await listReplies(hm, sam, false);
    expect(reply.files.map((f) => [f.fileName, f.documentId !== null])).toEqual([["resume.pdf", true], ["fake.pdf", false]]);
    expect((await listDocuments(hm, sam)).map((d) => d.fileName)).toEqual(["resume.pdf"]);
    // Staff see it; the candidate's own page doesn't list it as something they sent.
    const view = await getDb().transaction((tx) => applicantViewTx(tx, sam));
    expect(view!.documents).toEqual([]);
    const [copy] = (await readEmails()) as unknown as { attachments: { filename: string }[]; text: string }[];
    expect(copy.attachments.map((a) => a.filename)).toEqual(["resume.pdf"]);
    expect(copy.text).toContain("Not kept: fake.pdf");
  });

  it("an out-of-office is recorded and copied but is no New reply", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    await receive(address, { headers: { "auto-submitted": "auto-replied" } });
    expect((await replies())[0].automatic).toBe(true);
    expect((await needsReasons(hm)).map((x) => x.key)).not.toContain("new_reply");
    expect(await readEmails()).toHaveLength(1);
  });

  it("for an archived candidate is only forwarded: nothing about them is written", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    expect((await archiveCandidate(hm, sam)).ok).toBe(true);
    await receive(address);
    expect(await replies()).toEqual([]);
    expect((await readEmails()).map((m) => m.to)).toEqual(["office@example.org"]);
    expect(await outcomes()).toEqual(["forwarded"]);
  });

  it("for a deleted candidate is only forwarded, and delete takes the replies and addresses with it", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    await receive(address);
    await clearEmails();
    await getDb().transaction((tx) => deleteApplicationDataTx(tx, sam));
    expect(await replies()).toEqual([]);
    expect(await ownerDb().select().from(replyAddress)).toEqual([]);
    await receive(address);
    expect((await readEmails()).map((m) => m.to)).toEqual(["office@example.org"]);
    expect(await replies()).toEqual([]);
  });
});
