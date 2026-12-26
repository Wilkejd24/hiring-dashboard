// The purge's route, and the check that no table is left out.

import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as purgeRouteGet, POST as purgeRoute } from "@/app/internal/purge/route";
import { signJobToken } from "@/data/core/job-token";
import { PURGE_HANDLED_TABLES } from "@/data/hiring/purge-delete";
import { PURGE_STARTS_ON } from "@/data/hiring/retention";
import { storageDeletion } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { auditEvents, ownerDb, resetDatabase } from "./helpers";

describe("the purge job route", () => {
  beforeEach(resetDatabase);

  it("404 without a valid purge token, and nothing runs", async () => {
    const now = new Date();
    const post = (authorization?: string) =>
      purgeRoute(new Request("https://scheduled.internal/internal/purge", { method: "POST", headers: authorization ? { authorization } : {} }));
    expect((await post()).status).toBe(404);
    expect((await post("Bearer nonsense")).status).toBe(404);
    expect((await post(`Bearer ${await signJobToken("text_sweep", now)}`)).status).toBe(404);
    expect((await post(`Bearer ${await signJobToken("purge", new Date(now.getTime() - 120_000))}`)).status).toBe(404);
    expect((await purgeRouteGet()).status).toBe(404);
    expect(await getDb().select().from(storageDeletion)).toEqual([]);
    expect((await auditEvents()).filter((e) => e.action === "purge.ran")).toEqual([]);
  });

  it("a valid purge token runs the purge and answers counts only", async () => {
    const response = await purgeRoute(
      new Request("https://scheduled.internal/internal/purge", { method: "POST", headers: { authorization: `Bearer ${await signJobToken("purge", new Date())}` } }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(
      ["ran", "applicationsPurged", "applicationsSkipped", "applicationsFailed", "peoplePurged", "documentsPurged", "filesDeleted", "filesPending", "applicantLinksPruned", "shareLinksPurged"].sort(),
    );
    // Before PURGE_STARTS_ON (today, 2026) it does nothing; after it, it runs.
    expect(body.ran).toBe(Date.now() >= PURGE_STARTS_ON.getTime());
  });
});

describe("guard: every table that references applicant data is handled by the purge", () => {
  it("each table referencing application, person, document or share_link (directly or transitively) is in PURGE_HANDLED_TABLES", async () => {
    const result = await ownerDb().execute<{ tbl: string }>(sql`
      with recursive refs(oid) as (
        select c.conrelid from pg_constraint c
        where c.contype = 'f' and c.confrelid in ('public.application'::regclass, 'public.person'::regclass, 'public.document'::regclass, 'public.share_link'::regclass)
        union
        select c.conrelid from pg_constraint c join refs r on c.confrelid = r.oid where c.contype = 'f'
      )
      select distinct cl.relname as tbl from refs join pg_class cl on cl.oid = refs.oid order by 1`);
    const referencing = result.rows.map((r) => r.tbl);
    expect(referencing.length).toBeGreaterThan(10);
    const missing = [...referencing, "application", "person", "document", "share_link"].filter((t) => !PURGE_HANDLED_TABLES.includes(t));
    expect(missing, "tables the purge does not delete from; add them to data/hiring/purge-delete.ts").toEqual([]);
  });

  it("every handled table exists (no stale names)", async () => {
    const result = await ownerDb().execute<{ relname: string }>(
      sql`select relname from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace and relname in (${sql.join(
        PURGE_HANDLED_TABLES.map((t) => sql`${t}`),
        sql`, `,
      )})`,
    );
    expect(result.rows.map((r) => r.relname).sort()).toEqual([...PURGE_HANDLED_TABLES].sort());
  });

  it("no foreign key cascades: deletes stay explicit", async () => {
    const result = await ownerDb().execute<{ n: number }>(
      sql`select count(*)::int as n from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace and confrelid in ('public.application'::regclass, 'public.person'::regclass, 'public.document'::regclass) and confdeltype <> 'a'`,
    );
    expect(result.rows[0].n).toBe(0);
  });
});
