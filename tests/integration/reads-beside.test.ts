import { sql } from "drizzle-orm";
import type { Pool } from "pg";
import { beforeEach, describe, expect, it } from "vitest";
import { withAccess } from "@/data/access";
import { getApplication } from "@/data/access/candidates";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

/** Perf: an access check may read independent things on other connections; the check and its event do not change. */
const request = { permission: "candidate.view", action: "reads.checked", record: { type: "role" } } as const;
const viewer = async () => actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
const connection = sql<{ pid: number }>`select pg_backend_pid() as pid`;
const pid = async (on: { execute: (q: typeof connection) => Promise<{ rows: unknown[] }> }) => ((await on.execute(connection)).rows[0] as { pid: number }).pid;
const events = async () => (await auditEvents()).filter((e) => e.action === "reads.checked");

describe("reads beside an access check's transaction", () => {
  beforeEach(resetDatabase);

  it("answers in the order asked, off the transaction's connection, and records one event", async () => {
    const actor = await viewer();
    const answer = await withAccess(actor, request, async (tx, _a, read) => {
      const own = await pid(tx);
      const others = await read(pid, pid, () => "third");
      return { own, others };
    });
    expect(answer.others[0]).not.toBe(answer.own);
    expect(answer.others[1]).not.toBe(answer.own);
    expect(answer.others[2]).toBe("third");
    expect(await events()).toHaveLength(1);
  });

  it("a failing read fails the whole check: nothing returned, no event", async () => {
    const actor = await viewer();
    const failing = withAccess(actor, request, async (_tx, _a, read) => {
      await read(pid, (on) => on.execute(sql`select 1 / 0`));
      return "shown";
    });
    await expect(failing).rejects.toThrow();
    expect(await events()).toEqual([]);
  });

  it("many checks at once on one small pool all finish", async () => {
    const actor = await viewer();
    const role = await openRole(actor);
    const id = await addCandidateOk(actor, role.id, { name: "Sam Rivera", email: "sam.rivera@example.org" });
    const profiles = await Promise.all(Array.from({ length: 12 }, () => getApplication(actor, id, role.id)));
    expect(profiles.every((p) => p?.id === id)).toBe(true);
    expect((await auditEvents()).filter((e) => e.action === "application.viewed")).toHaveLength(12);
    expect((getDb() as unknown as { $client: Pool }).$client.waitingCount).toBe(0);
  }, 30_000);
});
