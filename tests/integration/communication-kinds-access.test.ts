// Story 22.16, on the database: the file to print and who may open it, a request with four kinds, and adding promotion after a yes.
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { AccessRefusedError, type UserActor } from "@/data/access";
import { getRequest, sayYes } from "@/data/access/communications-answers";
import { sendRequest, takeBackRequest } from "@/data/access/communications-asking";
import { addAttachments, listRequestFiles, openAttachment, removeAttachment } from "@/data/access/communications-attachments";
import { addJob } from "@/data/access/communications-design";
import { addPromotion } from "@/data/access/communications-promote";
import { jobsFor, type JobKind, type Need } from "@/data/communications/request";
import { ownerDb } from "./helpers";
import { input } from "./communication-kinds-form";
import { FILES, NOW, setUp, upload, type People } from "./fixtures/attachments";

let p: People;
beforeEach(async () => {
  p = await setUp();
});

const count = async (table: string) => Number((await ownerDb().execute(sql.raw(`SELECT count(*) AS n FROM ${table}`))).rows[0]!.n);
const send = async (needs: Need[], attachments?: { spot: "print" | "extra"; id?: string; link?: string; note: string }[], text = {}, lists = {}) => {
  const result = await sendRequest(p.sam, { ...input(needs, {}, text, lists), attachments: attachments && { items: attachments, removed: [] } } as never, NOW);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.data.id;
};
const view = async (id: string, actor: UserActor = p.lead) => (await getRequest(actor, id, NOW))!;
const places = async (id: string) => (await view(id)).answering?.places ?? (await view(id)).promoting!.places;
const sayIt = async (id: string, owners: Partial<Record<JobKind, UserActor>> = {}) => {
  const v = await view(id);
  const jobs = jobsFor(v.answers).map((kind) => ({ kind, ownerId: (owners[kind] ?? p.lead).userId, dueOn: "" }));
  const result = await sayYes(p.lead, id, v.stamp, { level: 4, placeIds: v.answering!.places.map((x) => x.id), when: "event", date: "", weeks: "", jobs, line: "" }, NOW);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
};
const canOpen = async (actor: UserActor, id: string) => (await openAttachment(actor, id, false).catch((e) => (e instanceof AccessRefusedError ? null : Promise.reject(e)))) !== null;

describe("the file to print", () => {
  const sendWithFile = async () => {
    const made = await upload(p.sam, { spot: "print", name: "cards.pdf", bytes: FILES.pdf(), small: null });
    if (!made.ok) throw new Error(JSON.stringify(made.error));
    const id = await send(["design", "print"], [{ spot: "print", id: made.data.id, note: "" }], { printHas: "" });
    return { id, file: made.data.id };
  };

  it("is for the asker, whoever handles requests and whoever has the printing", async () => {
    const { id, file } = await sendWithFile();
    await sayIt(id, { design: p.riley, print: p.jo });
    expect(await Promise.all([p.sam, p.lead, p.jo, p.riley].map((a) => canOpen(a, file)))).toEqual([true, true, true, false]);
    expect((await view(id, p.riley)).attachments).toEqual([]);
    expect((await view(id, p.jo)).attachments.map((a) => a.spot)).toEqual(["print"]);
  });

  it("is not one of the design's, and goes with the request when it is taken back", async () => {
    const { id } = await sendWithFile();
    expect((await listRequestFiles(p.lead, id))?.files ?? []).toEqual([]);
    expect(await takeBackRequest(p.sam, id, (await view(id, p.sam)).stamp)).toMatchObject({ ok: true });
    expect(await count("communication_attachment")).toBe(0);
  });

  it("cannot be removed while it is the only one and printing needs it", async () => {
    const { id, file } = await sendWithFile();
    expect(await removeAttachment(p.sam, file)).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await addAttachments(p.sam, id, [{ spot: "print", link: "example.org/new", note: "" }])).toMatchObject({ ok: true });
    expect(await removeAttachment(p.sam, file)).toMatchObject({ ok: true });
  });

  it("is refused when it is missing", async () => {
    const result = await sendRequest(p.sam, input(["print"], {}, { printHas: "" }), NOW);
    expect(result).toMatchObject({ ok: false, error: { fields: { "attachments-print": expect.any(String) } } });
  });
});

describe("four kinds in one request", () => {
  it("makes a job for each, and printing for the design", async () => {
    const id = await send(["design", "tell", "signup", "web"], undefined, { print: "yes", size2: "letter", copies: "9", paper: "thick" }, { pieces: ["flyer"] });
    await sayIt(id);
    expect((await view(id)).jobs.map((j) => j.kind).sort()).toEqual(["design", "print", "signup", "web"]);
  });
});

describe("adding promotion after a yes", () => {
  const plan = async (id: string) => ({ level: 4, placeIds: (await places(id)).map((x) => x.id), when: "event" as const, date: "", weeks: "" });
  const accepted = async () => {
    const id = await send(["event"]);
    await sayIt(id);
    return id;
  };

  it("puts it on the plan and adds the need, once", async () => {
    const id = await accepted();
    const chosen = await plan(id);
    expect(await addPromotion(p.lead, id, { ...chosen, placeIds: [] }, NOW)).toMatchObject({ ok: false, error: { fields: { places: expect.any(String) } } });
    expect(await count("communication_item")).toBe(0);
    expect(await addPromotion(p.lead, id, chosen, NOW)).toMatchObject({ ok: true });
    const after = await view(id);
    expect(after.answers.needs).toEqual(["event", "tell"]);
    expect(after.itemId).not.toBeNull();
    expect(after.places.length).toBeGreaterThan(0);
    expect(after.promoting).toBeNull();
    expect(await addPromotion(p.lead, id, chosen, NOW)).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await count("communication_item")).toBe(1);
    // The other parts are added as before, a meeting only to a big event.
    expect(await addJob(p.lead, id, "print")).toMatchObject({ ok: true });
  });

  it("is not offered once the day has gone by", async () => {
    const id = await accepted();
    const chosen = await plan(id);
    const later = new Date("2027-03-20T12:00:00Z");
    expect((await getRequest(p.lead, id, later))!.promoting).toBeNull();
    expect(await addPromotion(p.lead, id, chosen, later)).toMatchObject({ ok: false, error: { code: "conflict" } });
  });

  it("is not for a request that waits or was declined, nor for someone who may not", async () => {
    const id = await send(["event"]);
    const chosen = await plan(id);
    expect(await addPromotion(p.lead, id, chosen, NOW)).toMatchObject({ ok: false, error: { code: "conflict" } });
    await ownerDb().execute(sql`UPDATE communication_request SET state = 'declined' WHERE id = ${id}`);
    expect(await addPromotion(p.lead, id, chosen, NOW)).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await addPromotion(p.sam, id, chosen, NOW)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await count("communication_item")).toBe(0);
    const web = await send(["web"]);
    await sayIt(web);
    expect(await addJob(p.lead, web, "event")).toMatchObject({ ok: false });
  });
});
