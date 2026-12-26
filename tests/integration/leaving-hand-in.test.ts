// Handing in for them, and their links and interviews.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { getLeaving, handInFor, leftInterviewsTx, leftLinksTx } from "@/data/access/leaving";
import { getFinance, getFinanceHandIn, getHandInScreen, markPaidBack, MADE_HAND_IN, sendBack, undoPaidBack } from "@/data/access/receipts-hand-in";
import { createShareLink, revokeShareLink } from "@/data/access/share-links";
import { setUserActive } from "@/data/access/users";
import * as hiring from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { receiptHandIn } from "@/data/receipts/schema";
import { addCandidateOk, auditEvents, openRole, ownerDb, setFinance } from "./helpers";
import { admin, bookkeeper, finance2, manager, sam, unwrap, receiptOf, tripOf, deactivate, reactivate, leftOf, seen, person, setUpFile } from "./leaving-setup";

setUpFile();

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
    await setFinance(finance2.userId, false);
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
