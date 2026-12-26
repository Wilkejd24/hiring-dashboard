import { eq } from "drizzle-orm";
import pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createUser, setUserActive, updateUser } from "@/data/access/users";
import { user } from "@/data/core/schema";
import { getDb } from "@/data/platform/db";
import { accessFor, actorFor, addUser, auditEvents, resetDatabase } from "./helpers";
import { TEST_DATABASE_URL } from "./test-env";

/**
 * Story 6.1 (E01-REQ-11, story 1.3 review F2): an admin's user change that
 * waits on the admins' lock while another admin demotes or deactivates them
 * is refused and recorded, not committed as allowed. Two connections: B's
 * uncommitted change holds A's row; A's change starts and blocks; B commits.
 */

const clients: pg.Client[] = [];
async function client(): Promise<pg.Client> {
  const c = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await c.connect();
  clients.push(c);
  return c;
}

/** Waits until a backend other than `blockerPid` waits on a lock in this database. */
async function waitUntilBlocked(watcher: pg.Client, blockerPid: number): Promise<void> {
  for (let i = 0; i < 400; i++) {
    const { rows } = await watcher.query(
      // pg_locks, not pg_stat_activity's wait_event: an owner that isn't a superuser can't see another role's wait there.
      "select count(*)::int as n from pg_locks l join pg_stat_activity a on a.pid = l.pid where not l.granted and l.pid <> $1 and a.datname = current_database()",
      [blockerPid],
    );
    if (rows[0].n > 0) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error("the change never waited on the lock");
}

describe("story 6.1: admin changes wait out a concurrent demotion", () => {
  beforeEach(async () => {
    await resetDatabase();
  });
  afterEach(async () => {
    for (const c of clients.splice(0)) await c.end().catch(() => undefined);
  });

  for (const change of [
    { name: "demoted", sql: `update "user" set app_role = 'interviewer' where id = $1` },
    { name: "deactivated", sql: `update "user" set active = false where id = $1` },
  ]) {
    for (const op of ["update", "deactivate", "create"] as const) {
      it(`${change.name} while waiting: A's ${op} is refused; C unchanged; one refused event; no allowed event`, async () => {
        const a = await addUser({ email: "a@example.org", name: "A", appRole: "admin" });
        await addUser({ email: "b@example.org", name: "B", appRole: "admin" });
        const c = await addUser({ email: "c@example.org", name: "Cal", appRole: "interviewer" });
        const before = (await auditEvents()).length;

        const blocker = await client();
        const watcher = await client();
        const pid = (await blocker.query("select pg_backend_pid() as pid")).rows[0].pid as number;
        await blocker.query("begin");
        await blocker.query(change.sql, [a.id]);

        const pending =
          op === "update"
            ? updateUser(actorFor(a), c.id, { name: "Cal", access: accessFor("admin") })
            : op === "deactivate"
              ? setUserActive(actorFor(a), c.id, false)
              : createUser(actorFor(a), { email: "new@example.org", access: accessFor("admin"), name: "New" });
        await waitUntilBlocked(watcher, pid);
        await blocker.query("commit");
        const result = await pending;

        expect(result).toMatchObject({ ok: false, error: { code: "forbidden" } });
        expect((await getDb().select().from(user).where(eq(user.id, c.id)))[0]).toMatchObject({
          appRole: "interviewer",
          active: true,
        });
        expect(await getDb().select().from(user).where(eq(user.email, "new@example.org"))).toHaveLength(0);
        const added = (await auditEvents()).slice(before);
        expect(added).toEqual([
          expect.objectContaining({
            actorUserId: a.id,
            outcome: "refused",
            details: { permission: "user.manage", rule: "actor_not_admin" },
          }),
        ]);
      });
    }
  }

  it("a waiting change by an admin who stays admin goes through", async () => {
    const a = await addUser({ email: "a@example.org", name: "A", appRole: "admin" });
    const b = await addUser({ email: "b@example.org", name: "B", appRole: "admin" });
    const c = await addUser({ email: "c@example.org", name: "Cal", appRole: "interviewer" });
    const blocker = await client();
    const watcher = await client();
    const pid = (await blocker.query("select pg_backend_pid() as pid")).rows[0].pid as number;
    await blocker.query("begin");
    await blocker.query(`update "user" set name = 'B2' where id = $1`, [b.id]);
    const pending = updateUser(actorFor(a), c.id, { name: "Cal", access: accessFor("hiring_manager") });
    await waitUntilBlocked(watcher, pid);
    await blocker.query("commit");
    expect(await pending).toMatchObject({ ok: true });
  });

  it("E01-REQ-09: an admin demotes and deactivates themself while another admin remains", async () => {
    const a = await addUser({ email: "a@example.org", name: "A", appRole: "admin" });
    await addUser({ email: "b@example.org", name: "B", appRole: "admin" });
    expect(await updateUser(actorFor(a), a.id, { name: "A", access: accessFor("hiring_manager") })).toMatchObject({ ok: true });
    const d = await addUser({ email: "d@example.org", name: "D", appRole: "admin" });
    expect(await setUserActive(actorFor(d), d.id, false)).toMatchObject({ ok: true });
  });

  it("no deadlock: two admins change each other at the same moment; one wins, the other is refused", async () => {
    const a = await addUser({ email: "a@example.org", name: "A", appRole: "admin" });
    const b = await addUser({ email: "b@example.org", name: "B", appRole: "admin" });
    await addUser({ email: "c@example.org", name: "C", appRole: "admin" });
    for (let round = 0; round < 5; round++) {
      await getDb().update(user).set({ appRole: "admin", active: true }).where(eq(user.id, a.id));
      await getDb().update(user).set({ appRole: "admin", active: true }).where(eq(user.id, b.id));
      const results = await Promise.all([
        updateUser(actorFor(a), b.id, { name: "B", access: accessFor("interviewer") }),
        setUserActive(actorFor(b), a.id, false),
      ]);
      // Never a deadlock error: one change applies, the other waits it out and is refused.
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok && r.error.code === "forbidden")).toHaveLength(1);
    }
  });
});
