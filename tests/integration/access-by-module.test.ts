// Story 19.22: what each person can use, module by module.
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getInHands } from "@/data/access/leaving";
import { createUsers, updateUser } from "@/data/access/users";
import { readPasted } from "@/app/(staff)/settings/users/add/paste";
import { goingOff, turnOffTitle } from "@/app/(staff)/settings/users/[id]/turning-off";
import { modulesFor } from "@/components/menu/modules";
import { settingsFor } from "@/components/menu/settings-list";
import { appRoles, communicationsLevels, onboardingLevels, receiptsLevels } from "@/data/core/app-roles";
import { user } from "@/data/core/schema";
import { can, NEW_PERSON_ACCESS, permissions, raises, settledAccess, type Access, type FullAccess } from "@/data/identity/permissions";
import { staffSessionFrom } from "@/data/identity/session";
import { whoCan } from "@/data/identity/who-can";
import { withAccess } from "@/data/access";
import { getDb } from "@/data/platform/db";
import { accessFor, actorFor, addUser, auditEvents, ownerDb, resetDatabase, signIn } from "./helpers";

vi.mock("server-only", () => ({}));

const EVERY: (FullAccess & { communicationsAccess: boolean })[] = appRoles.flatMap((appRole) =>
  onboardingLevels.flatMap((onboardingLevel) =>
    receiptsLevels.flatMap((receiptsLevel) =>
      communicationsLevels.flatMap((communicationsLevel) =>
        [false, true].flatMap((financeAccess) => [false, true].map((communicationsAccess) => ({ appRole, onboardingLevel, receiptsLevel, communicationsLevel, financeAccess, communicationsAccess }))),
      ),
    ),
  ),
);
const OFF: FullAccess = { appRole: "staff", onboardingLevel: "off", receiptsLevel: "off", communicationsLevel: "off", financeAccess: false };

describe("one rule", () => {
  it("a level that is missing or unknown counts as off", () => {
    const outside = permissions.filter((p) => p !== "communications.own_job" && p !== "time_off.use");
    expect(permissions.filter((p) => can({ appRole: "staff" }, p))).toEqual(["communications.own_job", "time_off.use"]);
    for (const odd of [undefined, null, "", "Manage", "admin", "everyone", "constructor", "__proto__", 1, true]) {
      const who = { appRole: "staff", onboardingLevel: odd, receiptsLevel: odd, communicationsLevel: odd, financeAccess: odd === true ? "true" : odd, communicationsAccess: odd === true ? 1 : odd } as unknown as Access;
      for (const p of outside) expect(can(who, p), `${String(odd)} ${p}`).toBe(false);
      // "admin" is a role, only not a level.
      if (odd !== "admin") for (const p of permissions) expect(can({ appRole: odd, onboardingLevel: "manage" } as unknown as Access, p), `role ${String(odd)} ${p}`).toBe(false);
    }
  });

  it("each module is given apart from the others", () => {
    const all = (who: Partial<FullAccess>) => permissions.filter((p) => can({ ...OFF, ...who }, p) && !can(OFF, p));
    expect(all({ onboardingLevel: "manage" })).toEqual(["onboarding.view", "onboarding.manage"]);
    expect(all({ receiptsLevel: "own" })).toEqual(["receipts.use"]);
    expect(all({ communicationsLevel: "view" })).toEqual(["communications.view"]);
    for (const p of all({ appRole: "hiring_manager" })) expect(p).not.toMatch(/^(onboarding|receipts|communications|user|portal|access_log)\./);
    expect(modulesFor({ ...OFF, onboardingLevel: "view" }).map((m) => m.key)).toEqual(["onboarding"]);
    expect(modulesFor(OFF)).toEqual([]);
    expect(settingsFor(OFF)).toEqual([]);
    expect(modulesFor(accessFor("admin", settledAccess(accessFor("admin")))).length).toBe(4);
  });

  it("the condition for lists of people says the same as `can`, for every combination", async () => {
    await resetDatabase();
    const now = new Date();
    const ids = EVERY.map((_, i) => `0193e0a0-0000-7000-8000-${String(i).padStart(12, "0")}`);
    await getDb().insert(user).values(EVERY.map((a, i) => ({ id: ids[i]!, name: "Someone", email: `p${i}@example.org`, emailVerified: true, createdAt: now, updatedAt: now, ...a })));
    for (const p of permissions) {
      const found = new Set((await getDb().select({ id: user.id }).from(user).where(whoCan(p))).map((r) => r.id));
      EVERY.forEach((a, i) => {
        if (found.has(ids[i]!) !== can(a, p)) expect.fail(`${p} ${JSON.stringify(a)}`);
      });
    }
  });

  it("knows a raise from anything else", () => {
    for (const a of EVERY) expect(raises(a, settledAccess(a.appRole === "admin" ? a : { ...a, communicationsLevel: a.communicationsLevel })), JSON.stringify(a)).toBe(false);
    expect(raises(OFF, { ...OFF, receiptsLevel: "own" })).toBe(true);
    expect(raises({ ...OFF, appRole: "admin" }, accessFor("admin", { financeAccess: true, receiptsLevel: "own" }))).toBe(true);
  });
});

describe("changing it", () => {
  beforeEach(resetDatabase);
  const people = async () => ({
    ada: await addUser({ email: "ada@example.org", name: "Ada", appRole: "admin" }),
    sam: await addUser({ email: "sam@example.org", name: "Sam", appRole: "staff" }),
  });
  const stored = async (id: string) => (await getDb().select().from(user).where(eq(user.id, id)))[0]!;

  it("applies on the next request of someone already signed in, up and down", async () => {
    const { ada, sam } = await people();
    const cookie = await signIn("sam@example.org");
    const session = async () => (await staffSessionFrom(new Headers({ cookie })))!;
    expect(modulesFor(await session())).toEqual([]);
    const up: FullAccess = { ...OFF, appRole: "interviewer", onboardingLevel: "view", receiptsLevel: "own", communicationsLevel: "manage" };
    expect(await updateUser(actorFor(ada), sam.id, { access: up })).toMatchObject({ ok: true });
    const held = await session();
    expect(held).toMatchObject(up);
    expect(modulesFor(held).map((m) => m.key)).toEqual(["hiring", "onboarding", "receipts", "communications"]);
    expect(await updateUser(actorFor(ada), sam.id, { access: OFF })).toMatchObject({ ok: true });
    expect(modulesFor(await session())).toEqual([]);
    // A request that began before the change is refused inside its own transaction.
    const actor = { kind: "user" as const, ...held };
    for (const permission of ["candidate.view", "onboarding.view", "receipts.use", "communications.manage"] as const) {
      await expect(withAccess(actor, { permission, action: "thing.viewed", record: { type: "thing" } }, async () => 1), permission).rejects.toThrow();
    }
  });

  it("records what it was and what it became", async () => {
    const { ada, sam } = await people();
    await updateUser(actorFor(ada), sam.id, { access: { ...OFF, receiptsLevel: "setup", communicationsLevel: "manage" } });
    const [event] = (await auditEvents()).filter((e) => e.action === "user.updated");
    expect(event).toMatchObject({
      actorUserId: ada.id,
      recordId: sam.id,
      details: { from: { receiptsLevel: "off", communicationsLevel: "off", communicationsAccess: false }, to: { receiptsLevel: "setup", communicationsLevel: "manage", communicationsAccess: true } },
    });
  });

  it("needs every part, so nothing is left as it happened to be", async () => {
    const { ada, sam } = await people();
    for (const key of Object.keys(OFF)) {
      const access = Object.fromEntries(Object.entries(OFF).filter(([k]) => k !== key));
      expect(await updateUser(actorFor(ada), sam.id, { access }), key).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    }
    for (const access of [{ ...OFF, receiptsLevel: "all" }, { ...OFF, more: true }, "admin", null]) {
      expect(await updateUser(actorFor(ada), sam.id, { access })).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    }
  });

  it("never puts back what another admin changed since the page was opened", async () => {
    const admin = actorFor(await addUser({ email: "ada.stale@example.org", appRole: "admin" }));
    const sam = await addUser({ email: "sam.stale@example.org", appRole: "staff", receiptsLevel: "own" });
    await ownerDb().update(user).set({ financeAccess: true }).where(eq(user.id, sam.id));
    const shown = accessFor("staff", { receiptsLevel: "own", financeAccess: true });
    expect(await updateUser(admin, sam.id, { access: { ...shown, financeAccess: false }, was: shown })).toMatchObject({ ok: true });
    const events = (await auditEvents()).length;
    // A second page, still showing finance on.
    expect(await updateUser(admin, sam.id, { access: { ...shown, onboardingLevel: "view" }, was: shown })).toMatchObject({ ok: false, error: { code: "conflict" } });
    const [row] = await getDb().select().from(user).where(eq(user.id, sam.id));
    expect(row).toMatchObject({ financeAccess: false, onboardingLevel: "off" });
    expect(await auditEvents()).toHaveLength(events);
  });

  it("a new name alone leaves access as it is", async () => {
    const { ada, sam } = await people();
    await ownerDb().update(user).set({ financeAccess: true, communicationsAccess: true }).where(eq(user.id, sam.id));
    const was = await stored(sam.id);
    expect(await updateUser(actorFor(ada), sam.id, { name: "Samuel" })).toMatchObject({ ok: true });
    expect(await stored(sam.id)).toEqual({ ...was, name: "Samuel", updatedAt: expect.any(Date) });
  });

  it("an admin gets every module; finance goes with Receipts", async () => {
    const { ada, sam } = await people();
    await updateUser(actorFor(ada), sam.id, { access: { ...OFF, financeAccess: true } });
    expect(await stored(sam.id)).toMatchObject({ financeAccess: false });
    await updateUser(actorFor(ada), sam.id, { access: { ...OFF, appRole: "admin" } });
    expect(await stored(sam.id)).toMatchObject({ appRole: "admin", onboardingLevel: "manage", receiptsLevel: "setup", communicationsLevel: "manage", communicationsAccess: true, financeAccess: false });
  });

  it("nobody gives themselves more, an admin included; giving something up is fine", async () => {
    const { ada, sam } = await people();
    const bea = await addUser({ email: "bea@example.org", name: "Bea", appRole: "admin" });
    const top = settledAccess({ ...OFF, appRole: "admin" });
    expect(await updateUser(actorFor(sam), sam.id, { access: { ...OFF, receiptsLevel: "own" } })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await updateUser(actorFor(ada), ada.id, { access: { ...top, financeAccess: true } })).toMatchObject({ ok: false, error: { code: "forbidden", message: expect.stringContaining("Ask another admin") } });
    expect((await stored(ada.id)).financeAccess).toBe(false);
    expect((await auditEvents()).filter((e) => e.outcome === "refused").at(-1)).toMatchObject({ actorUserId: ada.id, details: { rule: "own_access" } });
    expect(await updateUser(actorFor(bea), ada.id, { access: { ...top, financeAccess: true } })).toMatchObject({ ok: true });
    expect(await updateUser(actorFor(ada), ada.id, { access: OFF })).toMatchObject({ ok: true });
    // Bea is the last admin now.
    expect(await updateUser(actorFor(bea), bea.id, { access: OFF })).toMatchObject({ ok: false, error: { code: "last_admin" } });
    expect(await updateUser(actorFor(ada), ada.id, { access: top })).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });
});

describe("adding several people", () => {
  beforeEach(resetDatabase);
  const one = (email: string, access: unknown = NEW_PERSON_ACCESS) => ({ name: "New Person", email, access });

  it("adds each with their own access and an event each", async () => {
    const ada = actorFor(await addUser({ email: "ada@example.org", appRole: "admin" }));
    const result = await createUsers(ada, [one("a@example.org"), one("b@example.org", { ...NEW_PERSON_ACCESS, communicationsLevel: "manage" })]);
    expect(result).toMatchObject({ ok: true, data: [{ receiptsLevel: "own", communicationsLevel: "view", appRole: "staff" }, { communicationsLevel: "manage", communicationsAccess: true }] });
    expect((await auditEvents()).filter((e) => e.action === "user.created").map((e) => (e.details as { email: string }).email).sort()).toEqual(["a@example.org", "b@example.org"]);
  });

  it("adds nobody when one is wrong, and says which", async () => {
    const ada = actorFor(await addUser({ email: "ada@example.org", name: "Ada", appRole: "admin" }));
    const taken = await createUsers(ada, [one("a@example.org"), one("ADA@example.org")]);
    expect(taken).toMatchObject({ ok: false, error: { code: "duplicate_email", fields: { "1.email": expect.stringContaining("Ada") } } });
    expect(await createUsers(ada, [one("a@example.org"), one("A@example.org")])).toMatchObject({ ok: false, error: { fields: { "1.email": expect.any(String) } } });
    expect(await createUsers(ada, [one("no"), one("b@example.org", {})])).toMatchObject({ ok: false, error: { fields: { "0.email": expect.any(String), "1.access": expect.any(String) } } });
    for (const input of [[], null, "x", Array.from({ length: 101 }, (_, i) => one(`p${i}@example.org`))]) expect(await createUsers(ada, input)).toMatchObject({ ok: false });
    expect((await getDb().select().from(user)).length).toBe(1);
  });

  it("is refused to anyone else, and recorded", async () => {
    const hm = actorFor(await addUser({ email: "hm@example.org" }));
    expect(await createUsers(hm, [one("a@example.org")])).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await auditEvents()).toMatchObject([{ action: "user.created", outcome: "refused" }]);
  });

  it("reads a pasted list", () => {
    expect(readPasted('Name\tEmail\nPat Pretend\tPat@Example.org\r\nKim Fictional <kim@example.org>\n"Sample, Lee", lee@example.org;\n\nrobin@example.org\nkim@example.org\nno address')).toEqual({
      people: [
        { name: "Pat Pretend", email: "pat@example.org" },
        { name: "Kim Fictional", email: "kim@example.org" },
        { name: "Sample Lee", email: "lee@example.org" },
        { name: "", email: "robin@example.org" },
      ],
      unread: ["Name\tEmail", "no address"],
    });
  });
});

describe("turning a module off", () => {
  beforeEach(resetDatabase);

  it("names only what goes from on to off", () => {
    const from = accessFor("interviewer", { receiptsLevel: "own" });
    expect(goingOff(from, { ...from, onboardingLevel: "manage" })).toEqual([]);
    const off = goingOff(from, OFF);
    expect(off.map((m) => m.key)).toEqual(["hiring", "onboarding", "receipts"]);
    expect(turnOffTitle(off, "Ash")).toBe("Turn off Hiring, Onboarding and Receipts for Ash?");
  });

  it("shows what is in their hands, to whoever manages people only, and changes nothing", async () => {
    const ada = actorFor(await addUser({ email: "ada@example.org", appRole: "admin" }));
    const sam = await addUser({ email: "sam@example.org", appRole: "interviewer" });
    await ownerDb().execute(sql`INSERT INTO receipt (id, owner_id) VALUES (gen_random_uuid(), ${sam.id})`);
    expect(await getInHands(ada, sam.id)).toEqual({ links: [], hiddenLinks: 0, interviews: [], hiddenInterviews: 0, calendar: false, onboardingTasks: 0, receipts: 1, trips: 0, designJobs: 0, planItems: 0 });
    expect(await getInHands(ada, "nobody")).toBeNull();
    await expect(getInHands(actorFor(sam), sam.id)).rejects.toThrow();
  });
});
