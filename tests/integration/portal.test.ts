// Story 19.3: links and the pinned notice on the portal home. Every person is made up; every address is example.org.
import { beforeEach, describe, expect, it } from "vitest";
import { AccessRefusedError, type UserActor } from "@/data/access";
import { deletePortalLink, getPortalSettings, movePortalLink, NOTICE_PAST, readPortal, removePortalNotice, savePortalLink, savePortalNotice } from "@/data/access/portal";
import { HTTPS_ONLY, httpsAddress } from "@/data/core/portal-model";
import { sql } from "drizzle-orm";
import { actorFor, addUser, auditEvents, ownerDb, resetDatabase } from "./helpers";

let admin: UserActor, hm: UserActor, staff: UserActor;

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  hm = actorFor(await addUser({ email: "hm@example.org", name: "Taylor Moss" }));
  staff = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
});

const link = (name: string, over: Record<string, unknown> = {}) => ({ place: "guide", name, line: "", url: "https://example.org/a", icon: "book", ...over });

async function add(name: string, over: Record<string, unknown> = {}) {
  const saved = await savePortalLink(admin, null, link(name, over));
  if (!saved.ok) throw new Error(saved.error.message);
  return saved.data.linkId;
}
const names = async () => (await readPortal(staff)).links.map((l) => l.name);
const portalEvents = async () => (await auditEvents()).filter((e) => e.action.startsWith("portal"));

describe("web addresses", () => {
  it("accepts https only, with no name or password inside it", () => {
    expect(httpsAddress(" https://example.org/a b ")).toBe("https://example.org/a%20b");
    for (const bad of ["http://example.org", "javascript:alert(1)", "data:text/html,x", "//example.org", "example.org", "https:example.org", "https://", "https://sam:secret@example.org", "HTTPS ://example.org"]) {
      expect(httpsAddress(bad), bad).toBeNull();
    }
  });

  it("refuses anything else on the server, and the database refuses it too", async () => {
    const refused = await savePortalLink(admin, null, link("Bad", { url: "javascript:alert(1)" }));
    expect(refused).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { url: HTTPS_ONLY } } });
    expect(await names()).toEqual([]);
    await add("Good");
    await expect(ownerDb().execute(sql`UPDATE portal_link SET url = 'http://example.org'`)).rejects.toThrow();
  });
});

describe("who may", () => {
  it("lets every signed-in person read, and only portal.manage change", async () => {
    const id = await add("Promotion guide");
    expect(await names()).toEqual(["Promotion guide"]);
    for (const actor of [hm, staff]) {
      expect(await savePortalLink(actor, null, link("No"))).toMatchObject({ ok: false, error: { code: "forbidden" } });
      expect(await savePortalLink(actor, id, link("No"))).toMatchObject({ ok: false });
      expect(await deletePortalLink(actor, id)).toMatchObject({ ok: false });
      expect(await movePortalLink(actor, id, "up")).toMatchObject({ ok: false });
      expect(await savePortalNotice(actor, { title: "No", line: "", lastDay: "" })).toMatchObject({ ok: false });
      expect(await removePortalNotice(actor)).toMatchObject({ ok: false });
      await expect(getPortalSettings(actor)).rejects.toBeInstanceOf(AccessRefusedError);
    }
    expect(await names()).toEqual(["Promotion guide"]);
    expect((await portalEvents()).filter((e) => e.outcome === "allowed")).toHaveLength(1);
  });

  it("records each change with ids only", async () => {
    const id = await add("Promotion guide");
    await savePortalLink(admin, id, link("Guide", { url: "https://example.org/b" }));
    await movePortalLink(admin, id, "down");
    await savePortalNotice(admin, { title: "Closed Monday", line: "", lastDay: "" });
    await removePortalNotice(admin);
    await deletePortalLink(admin, id);
    const events = await portalEvents();
    expect(events.map((e) => e.action).sort()).toEqual(["portal_link.moved", "portal_link.removed", "portal_link.saved", "portal_link.saved", "portal_notice.removed", "portal_notice.saved"]);
    expect(JSON.stringify(events.map((e) => e.details))).not.toMatch(/example|Guide|Monday/);
  });
});

describe("order", () => {
  it("adds at the end and moves within its place", async () => {
    const a = await add("A");
    await add("B");
    await add("Tool", { place: "tool" });
    const c = await add("C");
    const guides = async () => (await readPortal(staff)).links.filter((l) => l.place === "guide").map((l) => l.name);
    expect(await guides()).toEqual(["A", "B", "C"]);
    await movePortalLink(admin, c, "up");
    expect(await guides()).toEqual(["A", "C", "B"]);
    // At the end already: nothing changes.
    expect(await movePortalLink(admin, a, "up")).toMatchObject({ ok: true });
    expect(await guides()).toEqual(["A", "C", "B"]);
    // Moved to another place and back: it goes last.
    await savePortalLink(admin, a, link("A", { place: "tool" }));
    await savePortalLink(admin, a, link("A"));
    expect(await guides()).toEqual(["C", "B", "A"]);
    expect(await deletePortalLink(admin, a)).toMatchObject({ ok: true });
    expect(await savePortalLink(admin, a, link("A"))).toMatchObject({ ok: false, error: { code: "not_found" } });
  });
});

describe("notice", () => {
  const at = (iso: string) => new Date(iso);

  it("is one at a time, and goes by itself after its last day in church time", async () => {
    const now = at("2027-01-12T15:00:00Z");
    await savePortalNotice(admin, { title: "First", line: "", lastDay: "" }, now);
    await savePortalNotice(admin, { title: "Office closed Monday", line: "Back Tuesday.", lastDay: "2027-01-18" }, now);
    expect((await readPortal(staff, now)).notice).toEqual({ title: "Office closed Monday", line: "Back Tuesday.", lastDay: "2027-01-18" });
    // 11:30 PM on the 18th at the church is already the 19th in UTC.
    expect((await readPortal(staff, at("2027-01-19T05:30:00Z"))).notice).not.toBeNull();
    expect((await readPortal(staff, at("2027-01-19T06:30:00Z"))).notice).toBeNull();
    // Settings still shows it, so it can be changed or removed.
    expect((await getPortalSettings(admin)).notice?.title).toBe("Office closed Monday");
  });

  it("refuses a last day already past", async () => {
    const result = await savePortalNotice(admin, { title: "Late", line: "", lastDay: "2027-01-01" }, at("2027-01-12T15:00:00Z"));
    expect(result).toMatchObject({ ok: false, error: { fields: { lastDay: NOTICE_PAST } } });
  });
});
