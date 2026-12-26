import { readdirSync } from "node:fs";
import { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { countRead, STAFF_ROUTES, staffRoute, startTiming, timeQueries } from "@/data/platform/db-timing";

/** Perf measuring (temporary): the timing line carries a route pattern and numbers only. */
const url = process.env.DATABASE_URL!;

describe("staff route patterns", () => {
  it("lists every staff page", () => {
    const pages = readdirSync("app/(staff)", { recursive: true, encoding: "utf8" })
      .filter((f) => f === "page.tsx" || f.endsWith("/page.tsx"))
      .map((f) => `/${f.replace(/\([^/]*\)\//g, "").slice(0, -"page.tsx".length)}`.replace(/(.)\/$/, "$1"));
    expect([...STAFF_ROUTES].sort()).toEqual(pages.sort());
  });

  it("answers with the pattern, never the path; other paths are not timed", () => {
    expect(staffRoute("/roles/abc123/applications/def456")).toBe("/roles/[roleId]/applications/[applicationId]");
    expect(staffRoute("/")).toBe("/");
    for (const other of ["/jobs", "/jobs/abc", "/sign-in", "/api/auth/get-session", "/roles/abc/applications", "/files/token", "/r/token"]) expect(staffRoute(other)).toBeNull();
  });
});

describe("the timing line", () => {
  afterEach(() => vi.restoreAllMocks());

  it("counts statements and connections once the body has gone, with nothing about the query or the path", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const waiting: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => void waiting.push(p) };
    const timing = startTiming(new Request("https://x.test/roles/SECRET-ID?q=Sam", { headers: { rsc: "1" } }), ctx)!;
    const pool = new Pool({ connectionString: url, max: 3 });
    timeQueries(pool, ctx);
    await Promise.all([pool.query("select $1::text", ["sam@example.org"]), pool.query("select 1")]);
    const client = await pool.connect();
    await client.query("select 2");
    await expect(client.query("select 1 / 0")).rejects.toThrow();
    client.release();
    countRead(pool, "beside");
    countRead(pool, "beside");
    countRead(pool, "turn");

    const response = timing.finish(new Response("the page"));
    expect(await response.text()).toBe("the page");
    await Promise.all(waiting);
    await pool.end();

    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toBe("page_timing");
    const line = log.mock.calls[0][1] as Record<string, unknown>;
    expect(line).toMatchObject({ route: "/roles/[roleId]", kind: "click", statements: 4, connections: 2, peakOpen: 2, readsBeside: 2, readsInTurn: 1 });
    expect(Object.keys(line).sort()).toEqual(["busiestConnectionMs", "connectMs", "connections", "dbWaitMs", "firstAnswerMs", "kind", "peakOpen", "readsBeside", "readsInTurn", "route", "sinceLastAskedS", "slowestStatementMs", "statements", "totalMs"]);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/SECRET|Sam|sam@|select/);
  });

  it("tells a slow opening, a slow first answer, a slow statement and a long quiet apart", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const lines = () => log.mock.calls.map((c) => c[1] as Record<string, unknown>);
    /** A request on its own pool, as the Worker makes them; `timed` false: an API call, say. */
    const request = async (run: (pool: Pool) => Promise<void>, timed = true) => {
      const waiting: Promise<unknown>[] = [];
      const ctx = { waitUntil: (p: Promise<unknown>) => void waiting.push(p) };
      const timing = timed ? startTiming(new Request("https://x.test/today"), ctx)! : null;
      const pool = new Pool({ connectionString: url, max: 1 });
      timeQueries(pool, ctx);
      await run(pool);
      if (timing) await timing.finish(new Response("page")).text();
      await Promise.all(waiting);
      await pool.end();
    };
    // The clock moves only where the test moves it.
    await request(async (pool) => {
      await pool.query("select 1");
    }, false);
    now += 90_000;
    await request(async (pool) => {
      const opening = pool.connect();
      now += 200;
      const client = await opening;
      for (const ms of [3_000, 40]) {
        const answer = client.query("select 1");
        now += ms;
        await answer;
      }
      client.release();
    });

    expect(lines()).toHaveLength(1);
    // Quiet since the untimed request's statement.
    expect(lines()[0]).toMatchObject({ sinceLastAskedS: 90, connectMs: [200], firstAnswerMs: [3_200], slowestStatementMs: 3_000, dbWaitMs: 3_040 });
  });

  it("a request with no statements logs nothing", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const waiting: Promise<unknown>[] = [];
    const timing = startTiming(new Request("https://x.test/roles"), { waitUntil: (p) => void waiting.push(p) })!;
    await timing.finish(new Response("skeleton")).text();
    await Promise.all(waiting);
    expect(log).not.toHaveBeenCalled();
  });
});
