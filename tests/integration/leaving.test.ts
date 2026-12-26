// Who sees a departed person's receipts, and filling them in.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { AccessRefusedError } from "@/data/access";
import { fillLeftReceipt, findLeftFile, getLeaving, getLeftReceipts, handInFor, listLeftPeople } from "@/data/access/leaving";
import { receiptSplit } from "@/data/receipts/schema";
import { auditEvents, ownerDb, setFinance } from "./helpers";
import {
  admin,
  bookkeeper,
  manager,
  sam,
  account,
  unwrap,
  receiptOf,
  tripOf,
  deactivate,
  reactivate,
  receiptRow,
  leftOf,
  seen,
  fileResponse,
  setUpFile,
} from "./leaving-setup";

setUpFile();

describe("someone still active", () => {
  it("has none of their receipts opened, to anyone, on any path", async () => {
    const { id, fileId } = await receiptOf(sam, {}, false);
    for (const actor of [admin, bookkeeper]) {
      expect(await getLeftReceipts(actor, sam.userId)).toBeNull();
      expect(await handInFor(actor, sam.userId, { count: 1, totalCents: 4210 })).toMatchObject({ ok: false, error: { code: "active" } });
    }
    expect(await getLeaving(admin, sam.userId)).toBeNull();
    expect(await fillLeftReceipt(bookkeeper, sam.userId, id, { total: "1.00", date: "2026-12-01", accountId: account })).toMatchObject({ ok: false, error: { code: "active" } });
    expect(await findLeftFile(bookkeeper, fileId)).toBeNull();
    expect((await fileResponse("fin@example.org", fileId)).status).toBe(404);
    expect(await receiptRow(id)).toMatchObject({ draft: true, totalCents: null, state: "to_hand_in" });
    const actions = (await auditEvents()).map((e) => e.action);
    expect(actions).toContain("receipt.filled_in_refused");
    expect(actions).not.toContain("receipt.left_viewed");
    expect(actions).not.toContain("receipt_file.left_viewed");
  });
});

describe("who sees what of someone deactivated", () => {
  it("shows an admin without finance access counts only, and finance the receipts, each logged", async () => {
    await receiptOf(sam);
    await receiptOf(sam, {}, false);
    await tripOf(sam);
    await deactivate();

    const counts = await leftOf(admin);
    expect(counts).toMatchObject({ receipts: 2, trips: 1, totalCents: 4910, ready: { count: 2, totalCents: 4910 }, needs: { check: 1, account: 0, rate: 0 }, detail: null });
    expect(JSON.stringify(counts)).not.toContain("Paper Lantern");

    const full = await leftOf(bookkeeper);
    expect(full.detail!.receipts.map((r) => r.vendor)).toContain("Paper Lantern Supply");
    expect(full.detail!.trips).toHaveLength(1);

    const events = (await auditEvents()).filter((e) => e.action === "receipt.left_viewed");
    expect(events.map((e) => [e.actorUserId, e.recordId, e.details.shown])).toEqual([
      [admin.userId, sam.userId, "counts"],
      [bookkeeper.userId, sam.userId, "receipts"],
    ]);
  });

  it("refuses anyone who is neither, and records it", async () => {
    const { id, fileId } = await receiptOf(sam, {}, false);
    await deactivate();
    await expect(getLeftReceipts(manager, sam.userId)).rejects.toThrow(AccessRefusedError);
    await expect(handInFor(manager, sam.userId, { count: 1, totalCents: 1 })).rejects.toThrow(AccessRefusedError);
    await expect(getLeaving(bookkeeper, sam.userId)).rejects.toThrow(AccessRefusedError);
    for (const actor of [admin, manager]) {
      await expect(fillLeftReceipt(actor, sam.userId, id, { accountId: account })).rejects.toThrow(AccessRefusedError);
      await expect(findLeftFile(actor, fileId)).rejects.toThrow(AccessRefusedError);
    }
    expect((await fileResponse("admin@example.org", fileId)).status).toBe(404);
    expect((await auditEvents()).filter((e) => e.outcome === "refused").length).toBeGreaterThanOrEqual(5);
  });

  it("follows finance access as it is now, not as it was at sign-in", async () => {
    await receiptOf(sam);
    await deactivate();
    await setFinance(bookkeeper.userId, false);
    await expect(getLeftReceipts(bookkeeper, sam.userId)).rejects.toThrow(AccessRefusedError);
  });

  it("gives finance the photo, and logs it", async () => {
    const { fileId } = await receiptOf(sam);
    await deactivate();
    expect((await fileResponse("fin@example.org", fileId)).status).toBe(200);
    expect((await auditEvents()).some((e) => e.action === "receipt_file.left_viewed" && e.actorUserId === bookkeeper.userId)).toBe(true);
  });

  it("opens nothing again once they are reactivated", async () => {
    const { id, fileId } = await receiptOf(sam, {}, false);
    await deactivate();
    expect((await leftOf()).receipts).toBe(1);
    await reactivate();
    expect(await getLeftReceipts(bookkeeper, sam.userId)).toBeNull();
    expect(await getLeaving(admin, sam.userId)).toBeNull();
    expect(await findLeftFile(bookkeeper, fileId)).toBeNull();
    expect(await fillLeftReceipt(bookkeeper, sam.userId, id, { total: "5.00", date: "2026-12-01", accountId: account })).toMatchObject({ ok: false });
    expect(await handInFor(admin, sam.userId, { count: 1, totalCents: 500 })).toMatchObject({ ok: false });
    expect(await receiptRow(id)).toMatchObject({ draft: true, totalCents: null });
  });
});

describe("Finance's list of people who have left", () => {
  it("is for finance, holds only the deactivated with something left, and is logged", async () => {
    await receiptOf(sam);
    await tripOf(sam);
    await receiptOf(manager); // Still active.
    expect(await listLeftPeople(bookkeeper)).toEqual([]);
    await deactivate();
    expect(await listLeftPeople(bookkeeper)).toEqual([{ id: sam.userId, name: "Sam Staff", receipts: 1, trips: 1, totalCents: 4910 }]);
    for (const actor of [admin, manager]) await expect(listLeftPeople(actor)).rejects.toThrow(AccessRefusedError);
    const listed = (await auditEvents()).filter((e) => e.action === "receipt.left_listed" && e.outcome === "allowed");
    expect(listed.map((e) => [e.actorUserId, e.details.count])).toEqual([[bookkeeper.userId, 1]]);

    unwrap(await handInFor(bookkeeper, sam.userId, await seen(bookkeeper)));
    expect(await listLeftPeople(bookkeeper)).toEqual([]);
    await reactivate();
    expect(await listLeftPeople(bookkeeper)).toEqual([]);
  });
});

describe("filling in what is missing", () => {
  it("fills an unchecked receipt, and logs which fields without the amounts", async () => {
    const { id } = await receiptOf(sam, {}, false);
    await deactivate();
    expect(await fillLeftReceipt(bookkeeper, sam.userId, id, { total: "", date: "2026-12-01", accountId: account })).toMatchObject({ ok: false });
    expect(await fillLeftReceipt(bookkeeper, sam.userId, id, { total: "19.55", date: "", accountId: account })).toMatchObject({ ok: false });
    expect(await fillLeftReceipt(bookkeeper, sam.userId, id, { total: "19.55", date: "2026-12-01", accountId: "" })).toMatchObject({ ok: false });
    unwrap(await fillLeftReceipt(bookkeeper, sam.userId, id, { total: "19.55", date: "2026-12-01", paidBy: "own", accountId: account }));
    expect(await receiptRow(id)).toMatchObject({ draft: false, totalCents: 1955, date: "2026-12-01", paidBy: "own", ownerId: sam.userId });
    expect((await leftOf()).ready).toMatchObject({ count: 1, totalCents: 1955 });
    const event = (await auditEvents()).find((e) => e.action === "receipt.filled_in")!;
    expect(event).toMatchObject({ actorUserId: bookkeeper.userId, recordId: id, details: { ownerId: sam.userId, changed: ["date", "total", "paidBy", "account", "checked"] } });
    expect(JSON.stringify(event.details)).not.toContain("1955");
  });

  it("changes only the account of one that lacks only that, and nothing on one that is ready", async () => {
    const { id } = await receiptOf(sam);
    const ready = await receiptOf(sam);
    await ownerDb().delete(receiptSplit).where(eq(receiptSplit.receiptId, id));
    await deactivate();
    unwrap(await fillLeftReceipt(bookkeeper, sam.userId, id, { total: "999.00", date: "2020-01-01", paidBy: "church_card", accountId: account }));
    expect(await receiptRow(id)).toMatchObject({ totalCents: 4210, date: "2026-12-08", paidBy: "own" });
    expect(await fillLeftReceipt(bookkeeper, sam.userId, ready.id, { accountId: account })).toMatchObject({ ok: false, error: { code: "ready" } });
  });

  it("does not reach another person's receipt through a departed person's id", async () => {
    const theirs = await receiptOf(manager, {}, false);
    await deactivate();
    expect(await fillLeftReceipt(bookkeeper, sam.userId, theirs.id, { total: "1.00", date: "2026-12-01", accountId: account })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await findLeftFile(bookkeeper, theirs.fileId)).toBeNull();
  });
});
