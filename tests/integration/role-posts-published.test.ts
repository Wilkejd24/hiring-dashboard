// The line on /jobs and the 15-minute tick.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { POST as writeRoute, GET as writeGet } from "@/app/internal/posts-write/route";
import { signJobToken } from "@/data/core/job-token";
import { getJob, listJobs } from "@/data/access/public";
import { getRolePosts, saveRolePostText, writeDueRolePosts, writeRolePosts } from "@/data/access/role-posts";
import { isWritingDue, RUNS_PER_ROLE_PER_DAY } from "@/data/hiring/role-posts";
import { role, rolePosts } from "@/data/hiring/schema";
import { AiDraftError } from "@/data/platform/ai";
import { fakePostsService, setAiPostsServiceForTests } from "@/data/platform/ai-job-posts";
import { auditEvents, openRole, ownerDb } from "./helpers";
import { DESCRIPTION, counting, stored, auto, setup, view, good, setUpFile } from "./role-posts-setup";

setUpFile();

describe("the line on /jobs", () => {
  const card = async () => (await listJobs())[0].listingHook;
  const written = "AI draft: come and do work you'll see in people's lives.";

  const bad: [string, string][] = [
    ["too long", "you ".repeat(45)],
    ["naming the title", "Be the Youth Pastor they remember."],
    ["naming the town", "Come serve Lemont."],
    ["naming the pay", "Earn $52,000 doing what you love."],
  ];

  it("is the role's own when set, else the written one, kept while the page changes, and gone once closed", async () => {
    const { hm, roleId } = await setup();
    setAiPostsServiceForTests(fakePostsService);
    expect(await card()).toBeNull();
    await writeRolePosts(hm, roleId, auto);
    expect(await card()).toBe(written);
    expect((await getJob(roleId))!.listingHook).toBe(written);
    // The role itself is never written to, so the hash holds and nothing runs again.
    expect((await ownerDb().select().from(role).where(eq(role.id, roleId)))[0].listingHook).toBeNull();
    expect(await writeRolePosts(hm, roleId, auto)).toMatchObject({ ok: true, data: { skip: "current" } });
    await ownerDb().update(role).set({ listingHook: "Our own line." }).where(eq(role.id, roleId));
    expect(await card()).toBe("Our own line.");
    await ownerDb().update(role).set({ listingHook: null, publicDescription: "Changed." }).where(eq(role.id, roleId));
    expect(await card()).toBe(written);
    await ownerDb().update(role).set({ status: "on_hold" }).where(eq(role.id, roleId));
    expect(await listJobs()).toEqual([]);
    expect(await getJob(roleId)).toBeNull();
  });

  it("publishes nothing else from the stored row", async () => {
    const { hm, roleId } = await setup();
    setAiPostsServiceForTests(fakePostsService);
    await writeRolePosts(hm, roleId, auto);
    await saveRolePostText(hm, roleId, "email", "Secret words");
    expect(JSON.stringify([await listJobs(), await getJob(roleId)])).not.toMatch(/Secret words|please introduce|praying/);
  });

  it("treats a row written before there was a hook as having none, and due", async () => {
    const { hm, roleId } = await setup();
    setAiPostsServiceForTests(fakePostsService);
    await writeRolePosts(hm, roleId, auto);
    const old: Record<string, unknown> = { ...(await stored(roleId)).written! };
    delete old.hook;
    await ownerDb().update(rolePosts).set({ written: old as never, writtenHash: "from-version-4" }).where(eq(rolePosts.roleId, roleId));
    expect(await card()).toBeNull();
    expect(isWritingDue((await getRolePosts(hm, roleId))!)).toBe(true);
  });
  for (const [name, hook] of bad) {
    it(`shows nothing for a line ${name}`, async () => {
      const { hm, roleId } = await setup();
      setAiPostsServiceForTests(counting(async (i) => JSON.stringify({ ...(await good(i)), hook })).service);
      expect((await writeRolePosts(hm, roleId, auto)).ok).toBe(true);
      expect(await card()).toBeNull();
      expect((await view(hm, roleId)).facebook.written).toBe(true);
    });
  }
});

describe("the 15-minute tick", () => {
  const post = (token?: string) => writeRoute(new Request("https://example.test/internal/posts-write", { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {} }));
  const run = async () => (await post(await signJobToken("posts_write", new Date()))).json();
  /** Another listed role, a copy of the first's public page. */
  const another = async (hm: Awaited<ReturnType<typeof setup>>["hm"], title: string) => {
    const r = await openRole(hm, title);
    await ownerDb().update(role).set({ takesApplications: true, publicDescription: DESCRIPTION }).where(eq(role.id, r.id));
    return r.id;
  };

  it("writes a due role with nobody signed in, then makes no call while it is current", async () => {
    const { roleId } = await setup();
    const fake = counting();
    setAiPostsServiceForTests(fake.service);
    expect(await run()).toEqual({ wrote: 1, failed: 0 });
    expect(await stored(roleId)).toMatchObject({ writtenBy: null, runs: 1 });
    expect((await stored(roleId)).written?.hook).toBeTruthy();
    const events = (await auditEvents()).filter((e) => e.action === "role_posts.drafted");
    expect(events).toMatchObject([{ actorUserId: null, outcome: "allowed", recordId: roleId, details: { actor: "system", roleId, kind: "auto" } }]);
    expect(await run()).toEqual({ wrote: 0, failed: 0 });
    expect(fake.inputs).toHaveLength(1);
  });

  it("starts nothing without its own token", async () => {
    await setup();
    const fake = counting();
    setAiPostsServiceForTests(fake.service);
    expect((await post()).status).toBe(404);
    expect((await post(await signJobToken("text_sweep", new Date()))).status).toBe(404);
    expect((await post(await signJobToken("posts_write", new Date(Date.now() - 120_000)))).status).toBe(404);
    expect((await writeGet()).status).toBe(404);
    expect(fake.inputs).toHaveLength(0);
  });

  it("writes two roles a tick, and leaves unlisted ones alone", async () => {
    const { hm, roleId } = await setup();
    const second = await another(hm, "Organist");
    const third = await another(hm, "Sexton");
    const closed = await another(hm, "Cantor");
    await ownerDb().update(role).set({ status: "on_hold" }).where(eq(role.id, closed));
    const fake = counting();
    setAiPostsServiceForTests(fake.service);
    expect(await run()).toEqual({ wrote: 2, failed: 0 });
    expect(await run()).toEqual({ wrote: 1, failed: 0 });
    expect(await run()).toEqual({ wrote: 0, failed: 0 });
    for (const id of [roleId, second, third]) expect((await stored(id)).written).toBeTruthy();
    expect(await stored(closed)).toBeUndefined();
    expect(fake.inputs).toHaveLength(3);
  });

  it("keeps a person's edit, waits out a recent run and backs off after a failure", async () => {
    const { hm, roleId } = await setup();
    setAiPostsServiceForTests(fakePostsService);
    await run();
    await saveRolePostText(hm, roleId, "email", "My own words.");
    await ownerDb().update(role).set({ publicDescription: "Changed." }).where(eq(role.id, roleId));
    expect(await run()).toEqual({ wrote: 0, failed: 0 });
    await ownerDb().update(rolePosts).set({ writtenAt: new Date(Date.now() - 3_600_000) }).where(eq(rolePosts.roleId, roleId));
    const fake = counting(async () => Promise.reject(new AiDraftError("timeout")));
    setAiPostsServiceForTests(fake.service);
    expect(await run()).toEqual({ wrote: 0, failed: 1 });
    expect(await run()).toEqual({ wrote: 0, failed: 0 });
    expect(fake.inputs).toHaveLength(1);
    setAiPostsServiceForTests(fakePostsService);
    await ownerDb().update(rolePosts).set({ failedAt: new Date(Date.now() - 2 * 3_600_000) }).where(eq(rolePosts.roleId, roleId));
    expect(await run()).toEqual({ wrote: 1, failed: 0 });
    expect((await stored(roleId)).edits.email?.text).toBe("My own words.");
  });

  it("stops at the role's daily limit, and does nothing without a key", async () => {
    const { roleId } = await setup();
    setAiPostsServiceForTests(fakePostsService);
    await run();
    await ownerDb().update(rolePosts).set({ runs: RUNS_PER_ROLE_PER_DAY, writtenHash: "old", writtenAt: new Date(0) }).where(eq(rolePosts.roleId, roleId));
    expect(await writeDueRolePosts()).toEqual({ wrote: 0, failed: 0 });
    await ownerDb().update(rolePosts).set({ runs: 0 }).where(eq(rolePosts.roleId, roleId));
    setAiPostsServiceForTests(null);
    expect(await writeDueRolePosts()).toEqual({ wrote: 0, failed: 0 });
    expect((await stored(roleId)).writtenHash).toBe("old");
  });
});
