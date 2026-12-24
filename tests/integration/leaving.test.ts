// Story 19.9: what someone who has been deactivated leaves behind. Every person, shop, place, amount and file is
// made up.
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as financeFile } from "@/app/(staff)/receipts/finance/files/[fileId]/route";
import { AccessRefusedError, type UserActor } from "@/src/access";
import { fillLeftReceipt, findLeftFile, getLeaving, getLeftReceipts, handInFor, listLeftPeople, leftInterviewsTx, leftLinksTx } from "@/src/access/leaving";
import { addReceiptFile, saveReceipt, type SaveReceiptInput } from "@/src/access/receipts-add";
import { getFinance, getFinanceHandIn, getHandInScreen, markPaidBack, MADE_HAND_IN, sendBack, undoPaidBack } from "@/src/access/receipts-hand-in";
import { addTrip } from "@/src/access/receipts-mileage";
import { addAccount, addChartYear, saveMileageRate, setReceiptsOpenTo } from "@/src/access/receipts-setup";
import { createShareLink, revokeShareLink } from "@/src/access/share-links";
import { setFinanceAccess, setUserActive } from "@/src/access/users";
import * as hiring from "@/src/hiring/schema";
import { getDb } from "@/src/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/src/platform/files";
import { receipt, receiptHandIn, receiptSplit } from "@/src/receipts/schema";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, ownerDb, resetDatabase, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

let admin: UserActor, bookkeeper: UserActor, finance2: UserActor, manager: UserActor, sam: UserActor;
let account: string;

const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};

const JPEG = Uint8Array.from(
  Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z", "base64"),
);

const form = (over: Partial<SaveReceiptInput> = {}): SaveReceiptInput => ({
  vendor: "Paper Lantern Supply",
  date: "2026-12-08",
  total: "42.10",
  tax: "",
  tip: "",
  paymentMethod: "",
  cardLast4: "",
  purpose: "",
  paidBy: "own",
  splits: [{ accountId: account, amount: "" }],
  suggestedAccountId: null,
  ...over,
});

/** A receipt of theirs: checked, or, with `saved` false, only its photo. */
async function receiptOf(actor: UserActor, over: Partial<SaveReceiptInput> = {}, saved = true) {
  const id = uuidv7();
  const fileId = uuidv7();
  unwrap(await addReceiptFile(actor, { receiptId: id, fileId, append: false, last: true, original: JPEG, readable: JPEG, thumbnail: JPEG }));
  if (saved) unwrap(await saveReceipt(actor, id, form(over)));
  return { id, fileId };
}

const tripOf = async (actor: UserActor, date = "2026-12-03") =>
  unwrap(await addTrip(actor, { date, miles: "10", roundTrip: false, purpose: "Hospital visit", from: { label: "Church", lat: 39.7, lon: -89.7 }, to: { label: "Maple Diner", lat: 39.8, lon: -89.6 } })).id;

const deactivate = async () => unwrap(await setUserActive(admin, sam.userId, false));
const reactivate = async () => unwrap(await setUserActive(admin, sam.userId, true));
const receiptRow = async (id: string) => (await ownerDb().select().from(receipt).where(eq(receipt.id, id)))[0]!;
const leftOf = async (actor: UserActor = bookkeeper) => (await getLeftReceipts(actor, sam.userId))!;
const seen = async (actor: UserActor = admin) => {
  const { count, totalCents } = (await leftOf(actor)).ready;
  return { count, totalCents };
};
const fileResponse = async (email: string, fileId: string) =>
  financeFile(new Request(`${TEST_BASE_URL}/receipts/finance/files/${fileId}`, { headers: { cookie: await signIn(email) } }), { params: Promise.resolve({ fileId }) });

async function person(email: string, name: string, appRole: "staff" | "admin" | "hiring_manager", financeAccess = false) {
  const row = await addUser({ email, name, appRole });
  if (financeAccess) await setFinanceAccess(admin, row.id, true);
  return actorFor({ ...row, financeAccess });
}

beforeEach(async () => {
  await resetDatabase();
  setFileStoreForTests(memoryFileStore());
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  bookkeeper = await person("fin@example.org", "Fin Money", "staff", true);
  finance2 = await person("ivy@example.org", "Ivy Ledger", "staff", true);
  manager = await person("hal@example.org", "Hal Manager", "hiring_manager");
  sam = await person("sam@example.org", "Sam Staff", "staff");
  unwrap(await setReceiptsOpenTo(admin, "everyone"));
  unwrap(await addChartYear(admin, { year: 2026, copyFrom: null }));
  account = unwrap(await addAccount(admin, { year: 2026, number: "5120", name: "Office supplies", group: "" })).accountId;
  unwrap(await saveMileageRate(admin, null, { rate: "0.70", from: "2026-01-01", to: "" }));
});
afterEach(() => setFileStoreForTests(null));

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
    await setFinanceAccess(admin, bookkeeper.userId, false);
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

describe("handing in for them", () => {
  it("makes one ordinary hand-in in their name that says who pressed", async () => {
    await receiptOf(sam);
    await receiptOf(sam, {}, false);
    await tripOf(sam);
    await tripOf(sam, "2025-06-01"); // No rate for its date.
    await deactivate();
    const what = await seen();
    expect(what).toEqual({ count: 2, totalCents: 4910 });
    expect(await handInFor(admin, sam.userId, { ...what, totalCents: 1 })).toMatchObject({ ok: false, error: { code: "changed" } });
    const first = unwrap(await handInFor(admin, sam.userId, what));
    expect(await handInFor(admin, sam.userId, what)).toMatchObject({ ok: false });
    const rows = await ownerDb().select().from(receiptHandIn);
    expect(rows).toEqual([expect.objectContaining({ id: first.handInId, ownerId: sam.userId, handedInBy: admin.userId, state: "open" })]);
    expect((await getFinance(bookkeeper))!.waiting).toEqual([expect.objectContaining({ ownerName: "Sam Staff", ownerActive: false, handedInByName: "Ada Admin", mine: false })]);
    expect((await leftOf()).ready.count).toBe(0);
    expect((await leftOf())).toMatchObject({ receipts: 1, trips: 1 });
    expect((await auditEvents()).find((e) => e.action === "receipt_hand_in.made_for")).toMatchObject({ actorUserId: admin.userId, recordId: first.handInId, details: { ownerId: sam.userId, count: 2 } });

    await reactivate();
    expect((await getHandInScreen(sam))!.waiting).toHaveLength(1);
    expect((await getFinance(bookkeeper))!.waiting[0]).toMatchObject({ ownerActive: true, handedInByName: "Ada Admin" });
  });

  it("is not finished by whoever made it, while someone else in finance can", async () => {
    await receiptOf(sam);
    await deactivate();
    const { handInId } = unwrap(await handInFor(bookkeeper, sam.userId, await seen(bookkeeper)));
    const itemId = (await getFinanceHandIn(bookkeeper, handInId))!.content.receipts[0]!.itemId;
    expect((await getFinanceHandIn(bookkeeper, handInId))!.mayFinish).toBe(false);
    for (const result of [await markPaidBack(bookkeeper, handInId), await sendBack(bookkeeper, handInId, itemId, "No.")]) {
      expect(result).toMatchObject({ ok: false, error: { code: "own", message: MADE_HAND_IN } });
    }
    unwrap(await markPaidBack(finance2, handInId));
    expect(await undoPaidBack(bookkeeper, handInId)).toMatchObject({ ok: false, error: { code: "own" } });
  });

  it("may be finished by whoever made it when nobody else has finance access", async () => {
    await receiptOf(sam);
    await deactivate();
    await setFinanceAccess(admin, finance2.userId, false);
    const { handInId } = unwrap(await handInFor(bookkeeper, sam.userId, await seen(bookkeeper)));
    expect(unwrap(await markPaidBack(bookkeeper, handInId))).toMatchObject({ own: true });
  });

  it("puts a receipt sent back after they left on the list again", async () => {
    const { id } = await receiptOf(sam);
    await deactivate();
    const { handInId } = unwrap(await handInFor(admin, sam.userId, await seen()));
    const itemId = (await getFinanceHandIn(bookkeeper, handInId))!.content.receipts[0]!.itemId;
    unwrap(await sendBack(bookkeeper, handInId, itemId, "Which account is this?"));
    expect((await leftOf()).detail!.receipts).toEqual([expect.objectContaining({ id, note: "Which account is this?", problem: null })]);
  });
});

describe("links, interviews and the calendar", () => {
  async function leavingSetup() {
    const lead = await person("lee@example.org", "Lee Lead", "hiring_manager");
    const open = await openRole(admin, "Sexton");
    const hidden = await openRole(admin, "Treasurer");
    const unrelated = await openRole(admin, "Cook");
    for (const role of [open, hidden]) await ownerDb().insert(hiring.roleTeamMember).values({ roleId: role.id, userId: lead.userId });
    await ownerDb().update(hiring.role).set({ limitedToTeam: true }).where(eq(hiring.role.id, hidden.id));
    const applications: Record<string, string> = {};
    const links: Record<string, string> = {};
    for (const [key, role] of [["open", open], ["hidden", hidden], ["unrelated", unrelated]] as const) {
      applications[key] = await addCandidateOk(admin, role.id, { name: `Candidate ${key}`, email: `${key}@example.org` });
      links[key] = unwrap(await createShareLink(admin, role.id, { label: `${key} committee`, applicationIds: [applications[key]] })).id;
    }
    return { lead, links, applications, unrelated };
  }

  const interviewOn = async (applicationId: string, userId: string, startsAt: Date) => {
    const id = uuidv7();
    await ownerDb().insert(hiring.interview).values({ id, applicationId, title: "Interview", status: "scheduled", startsAt, lengthMinutes: 60, placeKind: "phone", place: "555-0100", via: "ics", scheduledBy: admin.userId });
    await ownerDb().insert(hiring.interviewInterviewer).values({ interviewId: id, userId });
    return id;
  };

  it("lists their active links and interviews ahead, and turns none off by itself", async () => {
    const { lead, links, applications } = await leavingSetup();
    const ahead = await interviewOn(applications.open!, lead.userId, new Date(Date.now() + 86_400_000));
    await interviewOn(applications.unrelated!, lead.userId, new Date(Date.now() - 86_400_000));
    await ownerDb().insert(hiring.calendarConnection).values({ id: uuidv7(), provider: "google", googleEmail: "calendar@example.org", scopes: "x", refreshTokenSealed: Buffer.from("x"), status: "connected", connectedBy: lead.userId, connectedAt: new Date() });
    unwrap(await setUserActive(admin, lead.userId, false));

    const found = (await getLeaving(admin, lead.userId))!;
    expect(found.links.map((l) => [l.roleTitle, l.label])).toEqual([["Sexton", "open committee"], ["Treasurer", "hidden committee"]]);
    expect(found.interviews).toEqual([expect.objectContaining({ id: ahead, candidate: "Candidate open", roleTitle: "Sexton" })]);
    expect(found.calendar).toBe(true);
    const revoked = await ownerDb().select().from(hiring.shareLink);
    expect(revoked.every((l) => l.revokedAt === null)).toBe(true);

    unwrap(await revokeShareLink(admin, links.open!));
    expect((await getLeaving(admin, lead.userId))!.links.map((l) => l.label)).toEqual(["hidden committee"]);
    expect((await auditEvents()).some((e) => e.action === "user.leaving_viewed" && e.recordId === lead.userId)).toBe(true);
  });

  it("lists a link they made on a role they are not on", async () => {
    const { lead, unrelated } = await leavingSetup();
    await ownerDb().update(hiring.shareLink).set({ createdBy: lead.userId }).where(eq(hiring.shareLink.roleId, unrelated.id));
    unwrap(await setUserActive(admin, lead.userId, false));
    expect((await getLeaving(admin, lead.userId))!.links.map((l) => l.roleTitle)).toContain("Cook");
  });

  it("counts, without naming, what is on a limited role the reader can't see", async () => {
    const { lead, applications } = await leavingSetup();
    await interviewOn(applications.hidden!, lead.userId, new Date(Date.now() + 86_400_000));
    const { links, interviews } = await getDb().transaction(async (tx) => ({
      links: await leftLinksTx(tx, manager, lead.userId),
      interviews: await leftInterviewsTx(tx, manager, lead.userId, new Date()),
    }));
    expect(links).toMatchObject({ hiddenLinks: 1 });
    expect(links.links.map((l) => l.roleTitle)).toEqual(["Sexton"]);
    expect(interviews).toEqual({ interviews: [], hiddenInterviews: 1 });
  });
});
