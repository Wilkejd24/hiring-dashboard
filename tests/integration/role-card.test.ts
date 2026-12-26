import { beforeEach, describe, expect, it } from "vitest";
import { getJob, listJobs } from "@/data/access/public";
import { updateRolePublic } from "@/data/access/roles";
import { CARD_PHOTOS, cardPhotoFor } from "@/data/hiring/card-photos";
import { setHumanCheckForTests } from "@/data/platform/captcha";
import { actorFor, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

const PUBLIC = { publicDescription: "Lead Sunday worship.", takesApplications: true };

describe("the role's card on /jobs: one-line hook and card photo", () => {
  beforeEach(async () => {
    await resetDatabase();
    setHumanCheckForTests(async () => "skipped");
  });

  async function setup() {
    const hm = actorFor(await addUser({ email: "petra.manager@example.org", name: "Petra Manager" }));
    return { hm, role: await openRole(hm, "Worship Leader") };
  }

  it("saves both, shows them publicly and audits their names only", async () => {
    const { hm, role } = await setup();
    expect((await updateRolePublic(hm, role.id, { ...PUBLIC, listingHook: "  Raise up\nleaders. ", cardPhoto: "worship" })).ok).toBe(true);
    expect((await listJobs())[0]).toMatchObject({ listingHook: "Raise up leaders.", cardPhoto: "worship" });
    expect(await getJob(role.id)).toMatchObject({ listingHook: "Raise up leaders.", cardPhoto: "worship" });
    const updated = (await auditEvents()).filter((e) => e.action === "role.updated").at(-1)!;
    expect((updated.details as { fields: string[] }).fields).toEqual(expect.arrayContaining(["listingHook", "cardPhoto"]));
    expect(JSON.stringify(updated.details)).not.toContain("leaders");
  });

  it("keeps saved values when left out and clears them when blank", async () => {
    const { hm, role } = await setup();
    await updateRolePublic(hm, role.id, { ...PUBLIC, listingHook: "A hook", cardPhoto: "kids" });
    await updateRolePublic(hm, role.id, PUBLIC);
    expect((await listJobs())[0]).toMatchObject({ listingHook: "A hook", cardPhoto: "kids" });
    await updateRolePublic(hm, role.id, { ...PUBLIC, listingHook: " ", cardPhoto: "" });
    expect((await listJobs())[0]).toMatchObject({ listingHook: null, cardPhoto: null });
  });

  it("refuses a hook over 160 characters and a photo outside the set", async () => {
    const { hm, role } = await setup();
    const long = await updateRolePublic(hm, role.id, { ...PUBLIC, listingHook: "x".repeat(161) });
    expect(long.ok ? null : long.error.fields?.listingHook).toBe("Keep the hook to 160 characters or fewer.");
    const bad = await updateRolePublic(hm, role.id, { ...PUBLIC, cardPhoto: "https://example.org/a.jpg" });
    expect(bad.ok ? null : bad.error.fields?.cardPhoto).toBe("Choose one of the listed photos.");
    expect((await updateRolePublic(hm, role.id, { ...PUBLIC, listingHook: "x".repeat(160) })).ok).toBe(true);
  });

  it("gives a role with no choice the same default every time, and roles differ", () => {
    const ids = Array.from({ length: 40 }, (_, i) => `0193e0a0-0000-7000-8000-${String(i * 7919).padStart(12, "0")}`);
    const picks = ids.map((id) => cardPhotoFor({ id, cardPhoto: null }).key);
    expect(ids.map((id) => cardPhotoFor({ id, cardPhoto: null }).key)).toEqual(picks);
    expect(new Set(picks).size).toBeGreaterThan(3);
    expect(cardPhotoFor({ id: ids[0]!, cardPhoto: "gone" }).key).toBe(picks[0]);
  });

  it("has a file for every built-in photo, each under 200 KB", async () => {
    const { statSync } = await import("node:fs");
    for (const photo of CARD_PHOTOS) expect(statSync(`public/careers/${photo.key}.webp`).size).toBeLessThan(200_000);
  });
});
