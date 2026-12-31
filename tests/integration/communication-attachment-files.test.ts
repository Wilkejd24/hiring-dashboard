// Story 22.13: which files are taken, the limits, how a stored file is served, when it goes, the brief and Download all.
import { sql } from "drizzle-orm";
import { unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as downloadAll } from "@/app/(staff)/communications/requests/[id]/files/route";
import { GET as getFile } from "@/app/(staff)/communications/requests/files/[id]/route";
import { POST as postFile } from "@/app/(staff)/communications/requests/upload/route";
import { removeUnsentUploads } from "@/data/access/attachment-uploads";
import { addAttachments } from "@/data/access/communications-attachments";
import { getRequest } from "@/data/access/communications-answers";
import { changeRequest, takeBackRequest } from "@/data/access/communications-requests";
import { markSent } from "@/data/access/communications-design";
import { getBrief, saveBrief } from "@/data/access/communications-brief";
import { keptName, sniffAttachment } from "@/data/communications/attachment-kinds";
import { ATTACHMENT_MAX_BYTES, TOO_LARGE, UNSENT_MAX, WRONG_KIND } from "@/data/communications/attachment-model";
import { zipNames } from "@/data/communications/attachment-zip";
import { setFileStoreForTests } from "@/data/platform/files";
import { accept, ask, attachmentRows, DESIGN, failed, FILES, files, item, linkTo, NOW, picked, queued, sent, setUp, stampFor, upload, type People } from "./fixtures/attachments";
import { ownerDb, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

let p: People;
beforeEach(async () => {
  p = await setUp();
});
afterEach(() => setFileStoreForTests(null));

const at = (id: string) => ({ params: Promise.resolve({ id }) });
const get = (path: string, cookie: string) => new Request(`${TEST_BASE_URL}${path}`, { headers: { cookie } });

describe("which files", () => {
  it("is decided from the first bytes, not the name", async () => {
    expect(await upload(p.sam, { name: "photo.jpg", bytes: FILES.program() })).toMatchObject({ error: { message: WRONG_KIND } });
    expect(await upload(p.sam, { spot: "inspiration", name: "mark.jpg", bytes: FILES.svg() })).toMatchObject(failed("wrong_type"));
    expect(await upload(p.sam, { spot: "inspiration", name: "pack.zip", bytes: FILES.zip() })).toMatchObject(failed("wrong_type"));
    expect(await upload(p.sam, { name: "pack.exe", bytes: FILES.zip() })).toMatchObject(failed("wrong_type"));
    expect(await upload(p.sam, { name: "brand.docx", bytes: FILES.zip() })).toMatchObject({ data: { mediaType: expect.stringContaining("wordprocessingml") } });
    expect(sniffAttachment(FILES.pdf(), "poster.ai")).toBe("ai");
    // A name whose ending says something else gets the right one added.
    expect(keptName("page.html", "png")).toBe("page.html.png");
    expect(keptName("../../a\u202Egnp.pdf", "pdf")).toBe("agnp.pdf");
  });

  it("keeps a small picture only when it is a small JPEG of a picture", async () => {
    await picked(p.sam, { name: "a.png", bytes: FILES.png(), small: FILES.jpeg() });
    await picked(p.sam, { name: "b.png", bytes: FILES.png(), small: FILES.svg() });
    await picked(p.sam, { name: "c.pdf", small: FILES.jpeg() });
    expect((await attachmentRows()).map((r) => [r.name, r.thumbnail_key !== null]).sort()).toEqual([["a.png", true], ["b.png", false], ["c.pdf", false]]);
  });

  it("refuses one too large, before the body is read", async () => {
    expect(await upload(p.sam, { bytes: new Uint8Array(ATTACHMENT_MAX_BYTES + 1) })).toMatchObject({ error: { message: TOO_LARGE } });
    const cookie = await signIn("sam@example.org");
    let read = false;
    const request = new Request(`${TEST_BASE_URL}/communications/requests/upload`, {
      method: "POST",
      headers: { cookie, origin: TEST_BASE_URL, host: "localhost:3000", "content-length": String(27 * 1024 * 1024), "content-type": "multipart/form-data; boundary=x" },
    });
    request.formData = async () => {
      read = true;
      return new FormData();
    };
    const response = await postFile(request);
    expect([response.status, read]).toEqual([413, false]);
    expect(files.keys()).toEqual([]);
  });
});

describe("limits", () => {
  it("holds ten in each spot, links counted, with two people at the limit", async () => {
    const nine = Array.from({ length: 9 }, (_, i) => linkTo(`example.org/${i}`));
    const request = await sent(p.sam, nine);
    const both = await Promise.all([addAttachments(p.sam, request, [linkTo("example.org/sam")]), addAttachments(p.lead, request, [linkTo("example.org/lead")])]);
    expect(both.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(await attachmentRows()).toHaveLength(10);
    expect(await addAttachments(p.lead, request, [linkTo("example.org/other", "inspiration")])).toMatchObject({ ok: true });
  });

  it("lets one person have only so many files waiting", async () => {
    for (let i = 0; i < UNSENT_MAX; i += 1) await picked(p.sam);
    expect(await upload(p.sam)).toMatchObject(failed("too_many"));
    expect(files.keys()).toHaveLength(UNSENT_MAX);
    expect(await upload(p.riley)).toMatchObject({ ok: true });
  });
});

describe("serving a file", () => {
  it("never shows an SVG or a HEIC in place", async () => {
    const svg = await picked(p.sam, { name: "logo.svg", bytes: FILES.svg() });
    const pdf = await picked(p.sam);
    const png = await picked(p.sam, { name: "a.png", bytes: FILES.png() });
    const cookie = await signIn("sam@example.org");
    const of = async (id: string) => (await getFile(get(`/communications/requests/files/${id}`, cookie), at(id))).headers;
    const unsafe = await of(svg);
    expect([unsafe.get("content-type"), unsafe.get("content-disposition")?.split(";")[0]]).toEqual(["application/octet-stream", "attachment"]);
    expect(unsafe.get("content-security-policy")).toContain("sandbox");
    expect(unsafe.get("x-content-type-options")).toBe("nosniff");
    expect(unsafe.get("cache-control")).toContain("no-store");
    expect((await of(pdf)).get("content-disposition")).toContain('inline; filename="template.pdf"');
    expect((await of(png)).get("content-security-policy")).toContain("sandbox");
    const stranger = await signIn("riley@example.org");
    expect((await getFile(get(`/communications/requests/files/${svg}`, stranger), at(svg))).status).toBe(404);
    expect((await getFile(get(`/communications/requests/files/${svg}`, ""), at(svg))).status).toBe(404);
  });

  it("downloads all in one ZIP, two of one name apart, links left out", async () => {
    const a = await picked(p.sam, { name: "logo.png", bytes: FILES.png() });
    const b = await picked(p.sam, { spot: "inspiration", name: "logo.png", bytes: FILES.png() });
    const request = await sent(p.sam, [item(a), item(b, "inspiration"), linkTo("example.org/x")]);
    const cookie = await signIn("sam@example.org");
    const response = await downloadAll(get(`/communications/requests/${request}/files`, cookie), at(request));
    expect(response.headers.get("content-disposition")).toContain("Soup Supper files.zip");
    expect(Object.keys(unzipSync(new Uint8Array(await response.arrayBuffer()))).sort()).toEqual(["logo (2).png", "logo.png"]);
    expect(zipNames(["a.pdf", "A.pdf", "../x", "a (2).pdf"])).toEqual(["a.pdf", "A (2).pdf", "_x", "a (2) (2).pdf"]);
  });

  it("downloads the one file there is, and nothing without files", async () => {
    const request = await sent(p.sam, [linkTo("example.org/x")]);
    const cookie = await signIn("sam@example.org");
    const all = () => downloadAll(get(`/communications/requests/${request}/files`, cookie), at(request));
    expect((await all()).status).toBe(404);
    await addAttachments(p.sam, request, [item(await picked(p.sam, { name: "one.pdf" }))]);
    expect((await all()).headers.get("content-disposition")).toContain('attachment; filename="one.pdf"');
  });
});

describe("when a file goes", () => {
  const keysOf = async () => (await attachmentRows()).flatMap((r) => [r.storage_key, r.thumbnail_key]).filter((k) => k !== null).sort();

  it("goes with a request taken back, every key, at once", async () => {
    const a = await picked(p.sam, { name: "a.png", bytes: FILES.png(), small: FILES.jpeg() });
    const b = await picked(p.sam, { spot: "inspiration" });
    const request = await sent(p.sam, [item(a), item(b, "inspiration")]);
    expect(files.keys()).toHaveLength(3);
    expect(await takeBackRequest(p.sam, request, await stampFor(p.sam, request))).toMatchObject({ ok: true });
    expect([await attachmentRows(), files.keys(), await queued()]).toEqual([[], [], []]);
  });

  it("stays queued when it cannot be deleted then", async () => {
    const a = await picked(p.sam);
    const request = await sent(p.sam, [item(a)]);
    const keys = await keysOf();
    files.delete = async () => {
      throw new Error("store down");
    };
    expect(await takeBackRequest(p.sam, request, await stampFor(p.sam, request))).toMatchObject({ ok: true });
    expect((await queued()).sort()).toEqual(keys);
  });

  it("removes what was picked and never sent after a day, whatever the purge's start date", async () => {
    const kept = await picked(p.sam);
    await sent(p.sam, [item(kept)]);
    await picked(p.sam);
    expect(await removeUnsentUploads(new Date())).toBe(0);
    await ownerDb().execute(sql`UPDATE communication_attachment SET created_at = now() - interval '25 hours'`);
    expect(await removeUnsentUploads(new Date())).toBe(1);
    expect((await attachmentRows()).map((r) => r.id)).toEqual([kept]);
    expect(files.keys()).toHaveLength(1);
  });
});

describe("the design brief", () => {
  // Only a request from before 22.14 holds a link answer, so it is one with the old answers.
  const OLD = { ...DESIGN, text: { size: "event", made: "A slide", seen: "Neighbors", links: "https://example.org/old I like the colors" }, lists: { used: ["Slides"] } };

  it("puts inspiration under Designs you like, after an old answer, and files to use at the end of the description", async () => {
    const a = await picked(p.sam, { spot: "inspiration", name: "supper-table.jpg", bytes: FILES.jpeg() });
    const b = await picked(p.sam, { name: "postcard-template.pdf" });
    const request = await sent(p.sam, [item(a, "inspiration", "The warm colors"), linkTo("example.org/market", "inspiration"), item(b, "extra", "Use this layout")], { answers: OLD });
    await accept(p, request);
    const { values } = (await getBrief(p.jo, request, NOW))!;
    expect(values.inspiration).toBe("https://example.org/old I like the colors\nsupper-table.jpg: The warm colors\nhttps://example.org/market");
    expect(values.description).toContain("\n\nFiles to use:\npostcard-template.pdf: Use this layout");
    expect((await getRequest(p.jo, request, NOW))!.design!.files).toEqual({ count: 2, addedSince: 0 });
  });

  it("keeps an edited brief, and says how many came after it was sent", async () => {
    const request = await sent(p.sam, [linkTo("example.org/first", "inspiration")]);
    await accept(p, request);
    const before = (await getBrief(p.jo, request, NOW))!;
    await saveBrief(p.jo, before.design.jobId, { version: before.design.version, values: { ...before.values, title: "Ours" } }, NOW);
    await addAttachments(p.sam, request, [linkTo("example.org/second")]);
    const edited = (await getBrief(p.jo, request, NOW))!;
    expect(edited.values.description).not.toContain("second");
    await markSent(p.jo, edited.design.jobId, edited.design.version, true, NOW);
    await addAttachments(p.sam, request, [linkTo("example.org/third")]);
    expect((await getRequest(p.jo, request, NOW))!.design!.files).toEqual({ count: 0, addedSince: 1 });
  });

  it("keeps the old link answer when the request is changed", async () => {
    const request = await sent(p.sam, [], { answers: OLD });
    await changeRequest(p.sam, request, await stampFor(p.sam, request), ask({ answers: (await getRequest(p.sam, request, NOW))!.answers }), NOW);
    expect((await getRequest(p.sam, request, NOW))!.answers.text.links).toBe(OLD.text.links);
  });
});
