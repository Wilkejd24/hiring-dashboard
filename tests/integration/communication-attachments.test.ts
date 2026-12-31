// Story 22.13: who may open, add and remove a request's attachments, in each state, and what the form keeps.
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AccessRefusedError, type UserActor } from "@/data/access";
import { discardUpload } from "@/data/access/attachment-uploads";
import { addAttachments, listRequestFiles, openAttachment, removeAttachment } from "@/data/access/communications-attachments";
import { getRequest } from "@/data/access/communications-answers";
import { changeRequest } from "@/data/access/communications-asking";
import { getAskForm } from "@/data/access/communications-requests";
import { markSent } from "@/data/access/communications-design";
import { setFileStoreForTests } from "@/data/platform/files";
import { accept, ask, attachmentRows, decline, failed, item, linkTo, NOW, picked, sent, setUp, stampFor, type People } from "./fixtures/attachments";
import { auditEvents, giveCommunicationsTo, ownerDb } from "./helpers";

let p: People;
beforeEach(async () => {
  p = await setUp();
});
afterEach(() => setFileStoreForTests(null));

const canOpen = async (actor: UserActor, id: string) => (await openAttachment(actor, id, false).catch((e) => (e instanceof AccessRefusedError ? null : Promise.reject(e)))) !== null;
const shown = async (actor: UserActor, requestId: string) => (await getRequest(actor, requestId, NOW))?.attachments ?? null;

describe("a file picked and not sent", () => {
  it("belongs to nobody but the person who added it", async () => {
    const id = await picked(p.sam);
    expect(await canOpen(p.sam, id)).toBe(true);
    for (const other of [p.riley, p.lead, p.admin]) expect(await canOpen(other, id)).toBe(false);
    await discardUpload(p.lead, id);
    expect(await attachmentRows()).toHaveLength(1);
    await discardUpload(p.sam, id);
    expect(await attachmentRows()).toEqual([]);
  });

  it("cannot be put on a request by someone else", async () => {
    const theirs = await picked(p.riley);
    const request = await sent(p.sam);
    expect(await addAttachments(p.sam, request, [item(theirs)])).toMatchObject(failed("invalid_input"));
    expect(await changeRequest(p.sam, request, await stampFor(p.sam, request), ask({ attachments: { items: [item(theirs)], removed: [] } }), NOW)).toMatchObject(failed("invalid_input"));
    expect((await attachmentRows())[0]!.request_id).toBeNull();
  });

  it("cannot be moved off the request it is on", async () => {
    const file = await picked(p.sam);
    await sent(p.sam, [item(file)]);
    const second = await sent(p.sam);
    expect(await addAttachments(p.sam, second, [item(file)])).toMatchObject(failed("invalid_input"));
  });
});

describe("who may open, add and remove", () => {
  it("before it is answered: the asker and whoever handles requests", async () => {
    const file = await picked(p.sam);
    const request = await sent(p.sam, [item(file, "extra", "The card")]);
    for (const actor of [p.sam, p.lead]) expect(await canOpen(actor, file)).toBe(true);
    for (const actor of [p.riley, p.jo]) {
      expect(await canOpen(actor, file)).toBe(false);
      expect(await shown(actor, request)).toBeNull();
      expect(await listRequestFiles(actor, request)).toBeNull();
      expect(await addAttachments(actor, request, [linkTo("example.org/a")])).toMatchObject(failed("not_found"));
      expect(await removeAttachment(actor, file)).toMatchObject(failed("not_found"));
    }
    expect(await addAttachments(p.lead, request, [linkTo("example.org/lead")])).toMatchObject({ ok: true });
    const lead = (await shown(p.lead, request))!;
    expect(lead.map((a) => a.canRemove)).toEqual([true, true]);
    // The asker removes on this page only what they added.
    const sams = (await shown(p.sam, request))!;
    expect(sams.map((a) => a.canRemove)).toEqual([true, false]);
    expect(await removeAttachment(p.sam, sams[1]!.id)).toMatchObject(failed("not_found"));
    expect(await removeAttachment(p.sam, file)).toMatchObject({ ok: true });
  });

  it("after a yes: the job owner opens and downloads only, with the module or without", async () => {
    const file = await picked(p.sam);
    const request = await sent(p.sam, [item(file)]);
    await accept(p, request);
    for (const open of ["everyone", "nobody"] as const) {
      await giveCommunicationsTo(open);
      const { jo } = p;
      expect(await canOpen(jo, file)).toBe(true);
      expect((await shown(jo, request))!.map((a) => a.canRemove)).toEqual([false]);
      expect((await getRequest(jo, request, NOW))!.canAttach).toBe(false);
      expect((await listRequestFiles(jo, request))!.files).toHaveLength(1);
      expect(await removeAttachment(jo, file)).toMatchObject({ ok: false });
      expect(await addAttachments(jo, request, [linkTo("example.org/a")])).toMatchObject({ ok: false });
    }
    await giveCommunicationsTo("everyone");
    // Someone with no job on it, and without the module, finds nothing.
    expect(await canOpen(p.riley, file)).toBe(false);
    expect(await addAttachments(p.sam, request, [linkTo("example.org/later")])).toMatchObject({ ok: true });
    expect(await addAttachments(p.lead, request, [linkTo("example.org/lead")])).toMatchObject({ ok: true });
  });

  it("after “not this time”: open only", async () => {
    const file = await picked(p.sam);
    const request = await sent(p.sam, [item(file)]);
    await decline(p, request);
    for (const actor of [p.sam, p.lead]) {
      expect(await canOpen(actor, file)).toBe(true);
      expect((await getRequest(actor, request, NOW))!.canAttach).toBe(false);
      expect((await shown(actor, request))!.map((a) => a.canRemove)).toEqual([false]);
      expect(await removeAttachment(actor, file)).toMatchObject(failed("conflict"));
      expect(await addAttachments(actor, request, [linkTo("example.org/a")])).toMatchObject(failed("conflict"));
    }
  });

  it("does not change a note from the request page", async () => {
    const file = await picked(p.sam);
    const request = await sent(p.sam, [item(file, "extra", "First")]);
    await accept(p, request);
    expect(await addAttachments(p.sam, request, [item(file, "extra", "Second")])).toMatchObject({ ok: true });
    expect((await attachmentRows())[0]!.note).toBe("First");
  });

  it("leaves the request's stamp, so a half-written answer is kept", async () => {
    const request = await sent(p.sam);
    const stamp = await stampFor(p.sam, request);
    await addAttachments(p.lead, request, [linkTo("example.org/a")]);
    expect(await stampFor(p.sam, request)).toBe(stamp);
  });

  it("says who added what came after the day it was sent", async () => {
    const request = await sent(p.sam, [linkTo("example.org/first")]);
    await addAttachments(p.sam, request, [linkTo("example.org/same-day")]);
    expect((await shown(p.sam, request))!.map((a) => a.added)).toEqual(["", ""]);
    // The request as if it had been sent the week before.
    await ownerDb().execute(sql`UPDATE communication_request SET created_at = created_at - interval '7 days' WHERE id = ${request}`);
    expect((await shown(p.sam, request))![0]!.added).toMatch(/^Added by you /);
    expect((await shown(p.lead, request))![0]!.added).toMatch(/^Added by sam Example /);
  });
});

describe("the form", () => {
  it("changes notes and removes on “Change it”, and leaves alone what it was never told of", async () => {
    const file = await picked(p.sam);
    const request = await sent(p.sam, [item(file, "extra", "Old"), linkTo("example.org/gone")]);
    const { attachments } = await getAskForm(p.sam, request, NOW);
    await addAttachments(p.lead, request, [linkTo("example.org/added-meanwhile")]);
    const change = { items: [item(file, "extra", "New")], removed: [attachments[1]!.id] };
    expect(await changeRequest(p.sam, request, await stampFor(p.sam, request), ask({ attachments: change }), NOW)).toMatchObject({ ok: true });
    expect((await attachmentRows()).map((r) => r.link ?? r.note)).toEqual(["New", "https://example.org/added-meanwhile"]);
  });

  it("leaves everything when a form from before the release sends no attachments", async () => {
    const request = await sent(p.sam, [linkTo("example.org/a", "inspiration")]);
    expect(await changeRequest(p.sam, request, await stampFor(p.sam, request), ask(), NOW)).toMatchObject({ ok: true });
    expect(await attachmentRows()).toHaveLength(1);
  });

  it("keeps inspiration only when design is asked for", async () => {
    const tell = { ...ask().answers, needs: ["tell" as const], text: { why: "Food", action: "Come" } };
    const file = await picked(p.sam, { spot: "inspiration" });
    await sent(p.sam, [item(file, "inspiration"), linkTo("example.org/like", "inspiration"), linkTo("example.org/use")], { answers: tell });
    expect((await attachmentRows()).map((r) => r.spot)).toEqual(["extra"]);
    const second = await sent(p.sam, [linkTo("example.org/like", "inspiration")]);
    await changeRequest(p.sam, second, await stampFor(p.sam, second), ask({ answers: tell, attachments: { items: [], removed: [] } }), NOW);
    expect((await attachmentRows()).filter((r) => r.request_id === second)).toEqual([]);
  });

  it("refuses links of other kinds", async () => {
    for (const link of ["javascript:alert(1)", "data:text/html,x", "ftp://example.org/a", "not a link", "nodot", `https://example.org/${"a".repeat(500)}`]) {
      await expect(sent(p.sam, [linkTo(link)])).rejects.toThrow(/attachment-link/);
    }
    await sent(p.sam, [linkTo(" example.org/page "), linkTo("http://example.org:8080/x")]);
    expect((await attachmentRows()).map((r) => r.link)).toEqual(["https://example.org/page", "http://example.org:8080/x"]);
  });

  it("puts no name, address or note in the log", async () => {
    const file = await picked(p.sam, { name: "quiet-name.pdf" });
    const request = await sent(p.sam, [item(file, "extra", "quiet-note"), linkTo("quiet-link.example.org")]);
    await openAttachment(p.lead, file, false);
    await listRequestFiles(p.lead, request);
    await removeAttachment(p.lead, file);
    expect(JSON.stringify(await auditEvents())).not.toMatch(/quiet-/);
  });
});

describe("what a page or a request claims", () => {
  it("removes through Change it only what that person added", async () => {
    const own = await picked(p.sam);
    const request = await sent(p.sam, [item(own)]);
    await addAttachments(p.lead, request, [linkTo("example.org/lead")]);
    const theirs = (await attachmentRows()).find((r) => r.link)!.id;
    const form = await getAskForm(p.sam, request, NOW);
    expect(form.attachments.map((a) => a.canRemove)).toEqual([true, false]);
    expect(await changeRequest(p.sam, request, await stampFor(p.sam, request), ask({ attachments: { items: [], removed: [own, theirs] } }), NOW)).toMatchObject({ ok: true });
    expect((await attachmentRows()).map((r) => r.id)).toEqual([theirs]);
  });

  it("is not believed about the spot a file went up to", async () => {
    const file = await picked(p.sam, { spot: "inspiration" });
    const request = await sent(p.sam);
    expect(await addAttachments(p.sam, request, [item(file, "extra")])).toMatchObject(failed("invalid_input"));
    expect((await attachmentRows())[0]!.request_id).toBeNull();
  });

  it("is out of date for the design once something is attached, and an untouched brief keeps up", async () => {
    const request = await sent(p.sam);
    await accept(p, request, p.lead);
    const design = async () => (await getRequest(p.lead, request, NOW))!.design!;
    const before = await design();
    await addAttachments(p.sam, request, [linkTo("example.org/first")]);
    expect(await markSent(p.lead, before.jobId, before.version, true, NOW)).toMatchObject(failed("conflict"));
    expect(await markSent(p.lead, before.jobId, (await design()).version, true, NOW)).toMatchObject({ ok: true });
    expect(await markSent(p.lead, before.jobId, (await design()).version, false, NOW)).toMatchObject({ ok: true });
    await addAttachments(p.sam, request, [linkTo("example.org/second")]);
    expect((await design()).work!.values.description).toContain("example.org/second");
  });
});
