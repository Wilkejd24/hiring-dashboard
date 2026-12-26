// Finance access, the module and whose receipts are whose.

import { isValidElement } from "react";
import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { AccessRefusedError } from "@/data/access";
import { getHandedInReceipt, getHandedInTrip, getMyReceipt, getMyTrip, listHandedInReceipts, listHandedInTrips, listMyReceipts, listMyTrips } from "@/data/access/receipts";
import { getReceiptAccounts } from "@/data/access/receipts-setup";
import { listUsers, updateUser } from "@/data/access/users";
import { staffSessionFrom } from "@/data/identity/session";
import { can, type AppRole } from "@/data/identity/permissions";
import { receiptsOpenTo } from "@/data/receipts/model";
import { modulesFor } from "@/components/menu/modules";
import { settingsFor } from "@/components/menu/settings-list";
import { accessFor, auditEvents, ownerDb, signIn, textOf } from "./helpers";
import { admin, hm, interviewer, staff, other, fresh, financeOn, open, unwrap, seed, setUpFile } from "./receipts-setup";

const request = vi.hoisted(() => ({ cookie: "" }));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

setUpFile();

describe("finance access", () => {
  const unwrapUsers = (users: { financeAccess: boolean }[]) => users.map((u) => u.financeAccess);
  it("is off for everyone, and no role brings it", async () => {
    expect(unwrapUsers(await listUsers(admin))).toEqual([false, false, false, false, false]);
    for (const role of ["admin", "hiring_manager", "interviewer", "staff"] as AppRole[]) {
      expect(can(accessFor(role), "receipts.finance"), role).toBe(false);
      expect(can({ appRole: role, financeAccess: false }, "receipts.finance"), role).toBe(false);
      expect(can({ appRole: role, financeAccess: true }, "receipts.finance"), role).toBe(true);
      expect(can({ appRole: role, financeAccess: true }, "receipts.set_up"), role).toBe(true);
      expect(can(accessFor(role), "receipts.set_up"), role).toBe(role === "admin");
      expect(can({ appRole: role, financeAccess: true }, "receipts.move"), role).toBe(role === "admin");
    }
    // The switch gives nothing else.
    expect(can({ appRole: "staff", financeAccess: true }, "candidate.view")).toBe(false);
    expect(can({ appRole: "staff", financeAccess: true }, "user.manage")).toBe(false);
    for (const actor of [admin, hm, interviewer, staff]) {
      await expect(listHandedInReceipts(actor)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(listHandedInTrips(actor)).rejects.toBeInstanceOf(AccessRefusedError);
    }
  });

  it("is given only by whoever manages users, never to oneself, and each change is recorded", async () => {
    const withFinance = (role: AppRole, financeAccess: boolean) => ({ access: accessFor(role, { receiptsLevel: "own", financeAccess }) });
    for (const actor of [hm, interviewer, staff]) {
      expect(await updateUser(actor, actor.userId, withFinance("staff", true))).toMatchObject({ ok: false, error: { code: "forbidden" } });
    }
    expect(await updateUser(admin, staff.userId, { access: { ...withFinance("staff", true).access, financeAccess: "yes" } })).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    await open("everyone");
    expect(await updateUser(admin, admin.userId, withFinance("admin", true))).toMatchObject({ ok: false, error: { code: "forbidden" } });
    for (const on of [true, true, false]) expect(unwrap(await updateUser(admin, staff.userId, withFinance("staff", on))).financeAccess).toBe(on);
    const events = (await auditEvents()).filter((e) => e.action === "user.updated" && e.outcome === "allowed");
    expect(events.map((e) => [e.recordId, e.details])).toEqual([
      [staff.userId, { from: { financeAccess: false }, to: { financeAccess: true } }],
      [staff.userId, { from: { financeAccess: true }, to: { financeAccess: false } }],
    ]);
  });

  it("switched off, works at once within a session", async () => {
    request.cookie = await signIn("sam@example.org");
    const session = async () => (await staffSessionFrom(new Headers({ cookie: request.cookie })))!;
    expect((await session()).financeAccess).toBe(false);
    await open("everyone");
    const on = await financeOn(staff);
    expect((await session()).financeAccess).toBe(true);
    expect(await listHandedInReceipts(on)).toEqual([]);
    expect(await updateUser(admin, staff.userId, { access: accessFor("staff") })).toMatchObject({ ok: true });
    expect((await session()).financeAccess).toBe(false);
    // Even an actor built before the switch was flipped is refused: the row is read again.
    await expect(listHandedInReceipts(on)).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(getReceiptAccounts(await fresh(staff))).rejects.toBeInstanceOf(AccessRefusedError);
  });

  it("brings its settings, and nothing of hiring", async () => {
    const on = await financeOn(staff);
    expect([...new Set(settingsFor(on).map((t) => t.group))]).toEqual(["receipts"]);
    expect(settingsFor(await fresh(other))).toEqual([]);
    expect(settingsFor(hm).map((t) => t.group)).not.toContain("receipts");
    expect(await getReceiptAccounts(on)).toBeTruthy();
  });
});

describe("who has the module", () => {
  const page = async (email: string) => {
    request.cookie = await signIn(email);
    const { default: ReceiptsPage } = await import("@/app/(staff)/receipts/(mine)/page");
    return ReceiptsPage();
  };
  const PEOPLE = [
    ["admin@example.org", "admin"],
    ["hm@example.org", "hiring_manager"],
    ["ira@example.org", "interviewer"],
    ["sam@example.org", "staff"],
  ] as const;

  it("the page does not exist for those without it", async () => {
    for (const openTo of receiptsOpenTo) {
      if (openTo !== "nobody") await open(openTo);
      for (const [email, role] of PEOPLE) {
        const shown = openTo === "everyone" || (openTo === "admins" && role === "admin");
        expect(modulesFor(accessFor(role)).some((m) => m.key === "receipts"), `${openTo} ${role}`).toBe(shown);
        if (shown) expect(isValidElement(await page(email))).toBe(true);
        else await expect(page(email), `${openTo} ${role}`).rejects.toMatchObject({ digest: expect.stringContaining("404") });
      }
    }
  });

  it("closed, shows no records either", async () => {
    const finance = await financeOn(hm);
    const ids = await seed(staff);
    await expect(listMyReceipts(staff)).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(getMyReceipt(staff, ids.handedIn)).rejects.toBeInstanceOf(AccessRefusedError);
    expect(await listHandedInReceipts(finance)).toEqual([]);
    await open("admins");
    await expect(listMyReceipts(staff)).rejects.toBeInstanceOf(AccessRefusedError);
    await open("everyone");
    expect(await listMyReceipts(staff)).toHaveLength(2);
  });
});

describe("a person's receipts are theirs", () => {
  it("reaches a record two ways: one's own, and handed in for finance", async () => {
    await open("everyone");
    const ids = await seed(staff);
    expect((await listMyReceipts(staff)).map((r) => r.id).sort()).toEqual([ids.handedIn, ids.mine].sort());
    expect(await listMyTrips(staff)).toHaveLength(2);
    expect((await getMyTrip(staff, ids.myTrip))?.id).toBe(ids.myTrip);
    // Nobody else, whatever their hiring role.
    for (const actor of [other, hm, interviewer, admin]) {
      expect(await listMyReceipts(actor)).toEqual([]);
      expect(await getMyReceipt(actor, ids.mine)).toBeNull();
      expect(await getMyTrip(actor, ids.myTrip)).toBeNull();
      await expect(getHandedInReceipt(actor, ids.handedIn)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(getHandedInTrip(actor, ids.trip)).rejects.toBeInstanceOf(AccessRefusedError);
    }
    const finance = await financeOn(other);
    expect((await listHandedInReceipts(finance)).map((r) => r.id)).toEqual([ids.handedIn]);
    expect((await listHandedInTrips(finance)).map((t) => t.id)).toEqual([ids.trip]);
    expect(await getHandedInReceipt(finance, ids.mine)).toBeNull();
    expect(await getHandedInTrip(finance, ids.myTrip)).toBeNull();
    // Finance access is not a way into "one's own".
    expect(await getMyReceipt(finance, ids.mine)).toBeNull();
    // Taken back, finance no longer sees it.
    await ownerDb().execute(sql`UPDATE receipt_hand_in SET state = 'taken_back'`);
    expect(await getHandedInReceipt(finance, ids.handedIn)).toBeNull();
    const events = (await auditEvents()).filter((e) => e.action.startsWith("receipt"));
    expect(textOf(events.map((e) => e.details))).not.toMatch(/Sample|1234/);
  });

  it("is held by one hand-in at a time, and only by its owner's", async () => {
    const ids = await seed(staff);
    const db = ownerDb();
    const second = uuidv7();
    await db.execute(sql`INSERT INTO receipt_hand_in (id, owner_id) VALUES (${second}, ${staff.userId})`);
    const add = (handIn: string, owner: string, receiptId: string) =>
      db.execute(sql`INSERT INTO receipt_hand_in_item (id, hand_in_id, owner_id, receipt_id) VALUES (${uuidv7()}, ${handIn}, ${owner}, ${receiptId})`);
    await expect(add(second, staff.userId, ids.handedIn)).rejects.toThrow();
    await expect(add(second, other.userId, ids.mine)).rejects.toThrow();
    await db.execute(sql`UPDATE receipt_hand_in_item SET released_at = now() WHERE receipt_id = ${ids.handedIn}`);
    await add(second, staff.userId, ids.handedIn);
  });

  it("stays when the person is deactivated, and no person or applicant cascades to it", async () => {
    await seed(staff);
    await expect(ownerDb().execute(sql`DELETE FROM "user" WHERE id = ${staff.userId}`)).rejects.toThrow();
    const links = await ownerDb().execute(sql`
      SELECT conrelid::regclass::text AS t, confrelid::regclass::text AS ref, confdeltype AS action
      FROM pg_constraint WHERE contype = 'f' AND conrelid::regclass::text LIKE 'receipt%'`);
    for (const row of links.rows as { t: string; ref: string; action: string }[]) {
      expect(["person", "application"], row.t).not.toContain(row.ref);
      if (row.ref === '"user"') expect(row.action, row.t).toBe("a");
    }
  });
});
