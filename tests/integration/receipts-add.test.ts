// Adding a receipt's file, and who may.

import { v7 as uuidv7 } from "uuid";
import { describe, expect, it, vi } from "vitest";
import { POST as readRoute } from "@/app/(staff)/receipts/read/route";
import { GET as fileRoute } from "@/app/(staff)/receipts/files/[fileId]/route";
import { POST as uploadRoute } from "@/app/(staff)/receipts/upload/route";
import { AccessRefusedError } from "@/data/access";
import { addReceiptFile, deleteReceipt, getReceiptFile, getReceiptView, listReceiptRows, readReceipt, saveReceipt, setReceiptPaidBy } from "@/data/access/receipts-add";
import { sniffPictureOrPdf } from "@/data/core/file-kind";
import { RECEIPT_FILE_MAX_BYTES, RECEIPT_MAX_FILES } from "@/data/receipts/model";
import { auditEvents, signIn, textOf } from "./helpers";
import { ORIGIN, admin, staff, other, finance, files, asked, open, jpeg, add, added, rowOf, form, setUpFile } from "./receipts-add-setup";

setUpFile();

describe("adding a file", () => {
  it("keeps the original untouched beside the readable copy, with its hash, as a draft to be read", async () => {
    const one = await added();
    expect(await rowOf(one.receiptId)).toMatchObject({ ownerId: staff.userId, draft: true, paidBy: "church_card", readingState: "pending", state: "to_hand_in" });
    expect(files.keys()).toHaveLength(3);
    expect(files.keys().every((k) => k.startsWith("receipts/"))).toBe(true);
    const view = await getReceiptView(staff, one.receiptId);
    expect(view!.files).toEqual([{ id: one.fileId, kind: "image", mediaType: "image/jpeg", hasReadable: true, pages: null }]);
    const found = await getReceiptFile(staff, one.fileId, "original");
    expect(new Uint8Array(await new Response(found!.stored.body).arrayBuffer())).toEqual(one.original);
  });

  it("keeps a smaller print copy beside the readable one, and deletes it with the receipt", async () => {
    const one = await added(staff, { readable: jpeg(2, 600), print: jpeg(4, 300) });
    const printed = files.keys().filter((k) => k.startsWith("print/"));
    expect(printed).toHaveLength(1);
    expect(files.keys()).toContain(printed[0]!.replace("print/", "receipts/"));
    expect(await addReceiptFile(staff, one)).toMatchObject({ ok: true });
    expect(files.keys()).toHaveLength(4);
    expect(await deleteReceipt(staff, one.receiptId)).toMatchObject({ ok: true });
    expect(files.keys()).toEqual([]);
  });

  it("takes no print copy that is not a smaller JPEG of a photo", async () => {
    await added(staff, { readable: jpeg(2, 300), print: jpeg(4, 300) });
    await added(staff, { readable: jpeg(2, 300), print: new TextEncoder().encode("not a picture") });
    await added(staff, { readable: null, print: jpeg(4, 10) });
    expect(files.keys().filter((k) => k.startsWith("print/"))).toEqual([]);
  });

  it("takes the same upload twice as one, and keeps no second copy", async () => {
    const one = await added();
    expect(await addReceiptFile(staff, one)).toMatchObject({ ok: true });
    expect((await getReceiptView(staff, one.receiptId))!.files).toHaveLength(1);
    expect(files.keys()).toHaveLength(3);
  });

  it("stays deleted when a photo still waiting on the phone is sent again", async () => {
    const one = await added();
    expect(await deleteReceipt(staff, one.receiptId)).toMatchObject({ ok: true });
    expect(await addReceiptFile(staff, one)).toMatchObject({ ok: false, error: { code: "deleted" } });
    expect((await add(staff, { receiptId: one.receiptId })).result).toMatchObject({ ok: false, error: { code: "deleted" } });
    expect(await rowOf(one.receiptId)).toBeUndefined();
    expect(files.keys()).toEqual([]);
  });

  it("stays deleted when the deletion lands while the next file is being stored", async () => {
    const one = await added();
    const put = files.put.bind(files);
    vi.spyOn(files, "put").mockImplementationOnce(async (...args) => {
      expect(await deleteReceipt(staff, one.receiptId)).toMatchObject({ ok: true });
      return put(...args);
    });
    expect((await add(staff, { receiptId: one.receiptId })).result).toMatchObject({ ok: false, error: { code: "deleted" } });
    expect(await rowOf(one.receiptId)).toBeUndefined();
    expect(files.keys()).toEqual([]);
  });

  it("refuses a type it does not know, a file too large, and a ninth page", async () => {
    expect((await add(staff, { original: new TextEncoder().encode("GIF89a not a receipt at all") })).result).toMatchObject({ ok: false, error: { code: "wrong_type" } });
    expect((await add(staff, { original: jpeg(1, RECEIPT_FILE_MAX_BYTES + 1) })).result).toMatchObject({ ok: false, error: { code: "too_large" } });
    expect(files.keys()).toEqual([]);
    const one = await added();
    for (let i = 1; i < RECEIPT_MAX_FILES; i++) await added(staff, { receiptId: one.receiptId, append: true, original: jpeg(i + 10) });
    expect((await add(staff, { receiptId: one.receiptId, append: true })).result).toMatchObject({ ok: false, error: { code: "too_many" } });
    expect(files.keys()).toHaveLength(3 * RECEIPT_MAX_FILES);
  });

  it("knows a file by its content, not its name", () => {
    expect(sniffPictureOrPdf(new TextEncoder().encode("%PDF-1.7 made up"))).toBe("application/pdf");
    expect(sniffPictureOrPdf(new TextEncoder().encode("\0\0\0\x18ftypheic made up"))).toBe("image/heic");
    expect(sniffPictureOrPdf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).toBe("image/png");
    expect(sniffPictureOrPdf(new TextEncoder().encode("<html>receipt.jpg</html>"))).toBeNull();
  });

  it("says when this person added the same file before, and keeps both; another person's is not told", async () => {
    const first = await added();
    expect(await add(staff)).toMatchObject({ result: { ok: true, data: { duplicate: true } } });
    const second = await added();
    expect((await getReceiptView(staff, second.receiptId))!.sameFile).not.toBeNull();
    expect(await add(other)).toMatchObject({ result: { ok: true, data: { duplicate: false } } });
    expect(await rowOf(first.receiptId)).toBeDefined();
  });
});

describe("another person, finance without a hand-in, and a closed module", () => {
  it("are refused on every read, change and file", async () => {
    const one = await added();
    const stored = files.keys().length;
    for (const actor of [other, finance, admin]) {
      expect(await getReceiptView(actor, one.receiptId)).toBeNull();
      expect(await listReceiptRows(actor)).toEqual([]);
      expect(await saveReceipt(actor, one.receiptId, form())).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(await deleteReceipt(actor, one.receiptId)).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(await setReceiptPaidBy(actor, one.receiptId, "own")).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(await readReceipt(actor, one.receiptId)).toBeNull();
      for (const variant of ["original", "readable", "thumbnail"] as const) expect(await getReceiptFile(actor, one.fileId, variant)).toBeNull();
      expect((await add(actor, { receiptId: one.receiptId, append: true })).result).toMatchObject({ ok: false, error: { code: "not_found" } });
      // Sending a new receipt under someone else's id adds nothing either.
      expect((await add(actor, { receiptId: one.receiptId })).result).toMatchObject({ ok: false });
    }
    expect(files.keys()).toHaveLength(stored);
    expect(asked).toEqual([]);
    expect((await getReceiptView(staff, one.receiptId))!.files).toHaveLength(1);
  });

  it("without the module, refuses the owner on every read and change, and keeps what they made", async () => {
    const one = await added();
    await open("nobody");
    await expect(getReceiptView(staff, one.receiptId)).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(listReceiptRows(staff)).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(saveReceipt(staff, one.receiptId, form())).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(deleteReceipt(staff, one.receiptId)).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(setReceiptPaidBy(staff, one.receiptId, "own")).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(readReceipt(staff, one.receiptId)).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(getReceiptFile(staff, one.fileId, "original")).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(add(staff)).rejects.toBeInstanceOf(AccessRefusedError);
    expect(await rowOf(one.receiptId)).toBeDefined();
    await open("everyone");
    expect(await getReceiptView(staff, one.receiptId)).not.toBeNull();
  });

  it("changes how one's own receipt was paid from the list, and nothing else", async () => {
    const one = await added();
    expect(await setReceiptPaidBy(staff, one.receiptId, "own")).toMatchObject({ ok: true });
    expect(await rowOf(one.receiptId)).toMatchObject({ paidBy: "own", draft: true, state: "to_hand_in" });
    expect((await listReceiptRows(staff))![0]).toMatchObject({ paidBy: "own", thumbFileId: one.fileId });
    expect(await setReceiptPaidBy(staff, one.receiptId, "cash" as never)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });

  it("puts no vendor, amount, card digits or file name in the audit log", async () => {
    const one = await added();
    await readReceipt(staff, one.receiptId);
    await saveReceipt(staff, one.receiptId, form({ cardLast4: "4242", purpose: "Made-up purpose" }));
    await getReceiptView(staff, one.receiptId);
    await getReceiptFile(staff, one.fileId, "original");
    await deleteReceipt(staff, one.receiptId);
    const log = textOf((await auditEvents()).filter((e) => e.action.startsWith("receipt")));
    expect(log).toContain("receipt.saved");
    for (const secret of ["Lantern", "42.1", "4210", "4242", "Made-up"]) expect(log).not.toContain(secret);
  });
});

describe("the routes", () => {
  async function upload(cookie: string, fields: Record<string, string | Blob>, headers: Record<string, string> = {}) {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    const sent = new Request(`${ORIGIN}/receipts/upload`, { method: "POST", body });
    const bytes = new Uint8Array(await sent.arrayBuffer());
    return uploadRoute(
      new Request(`${ORIGIN}/receipts/upload`, {
        method: "POST",
        body: bytes,
        headers: { cookie, origin: ORIGIN, "content-type": sent.headers.get("content-type")!, "content-length": String(bytes.length), ...headers },
      }),
    );
  }
  const fields = (owner: string) => ({ owner, receiptId: uuidv7(), fileId: uuidv7(), append: "0", last: "1", original: new Blob([jpeg()]) });
  const file = (cookie: string, id: string, v = "") => fileRoute(new Request(`${ORIGIN}/receipts/files/${id}${v}`, { headers: { cookie } }), { params: Promise.resolve({ fileId: id }) });
  const read = (cookie: string, id: string, origin = ORIGIN) =>
    readRoute(new Request(`${ORIGIN}/receipts/read`, { method: "POST", headers: { cookie, origin, "content-type": "application/json" }, body: JSON.stringify({ id }) }));

  it("sends a waiting photo only for the person who took it, signed in, from this app", async () => {
    const cookie = await signIn("sam@example.org");
    expect((await upload("", fields(staff.userId))).status).toBe(401);
    expect((await upload(cookie, fields(other.userId))).status).toBe(401);
    expect((await upload(cookie, fields(staff.userId), { origin: "https://elsewhere.example" })).status).toBe(403);
    expect((await upload(cookie, fields(staff.userId), { "content-length": String(200 * 1024 * 1024) })).status).toBe(413);
    expect(files.keys()).toEqual([]);
    const sent = fields(staff.userId);
    expect((await upload(cookie, sent)).status).toBe(200);
    await deleteReceipt(staff, sent.receiptId);
    expect((await upload(cookie, sent)).status).toBe(410);
    await open("nobody");
    expect((await upload(cookie, fields(staff.userId))).status).toBe(404);
  });

  it("serves a file to its owner only, privately and under a made-up name", async () => {
    const one = await added();
    const mine = await signIn("sam@example.org");
    const ok = await file(mine, one.fileId);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("private, no-store");
    expect(ok.headers.get("content-disposition")).toBe('inline; filename="receipt.jpg"');
    expect(ok.headers.get("content-security-policy")).toContain("sandbox");
    expect((await file("", one.fileId)).status).toBe(404);
    for (const email of ["lee@example.org", "fin@example.org", "admin@example.org"]) {
      const cookie = await signIn(email);
      for (const v of ["", "?v=readable", "?v=thumbnail"]) expect((await file(cookie, one.fileId, v)).status).toBe(404);
      expect((await read(cookie, one.receiptId)).status).toBe(404);
    }
    expect((await read("", one.receiptId)).status).toBe(401);
    expect((await read(mine, one.receiptId, "https://elsewhere.example")).status).toBe(403);
    expect((await read(mine, one.receiptId)).status).toBe(200);
    await open("nobody");
    expect((await file(mine, one.fileId)).status).toBe(404);
  });
});
