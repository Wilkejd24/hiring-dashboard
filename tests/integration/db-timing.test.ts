import { readdirSync } from "node:fs";
import { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isProbeTick, probe } from "@/src/platform/pipeline-probe";
import { STAFF_ROUTES, staffRoute, startTiming, timeQueries } from "@/src/platform/db-timing";

/** Perf measuring (temporary): the timing line carries a route pattern and numbers only; the probe reads no table. */
const url = process.env.DATABASE_URL!;

describe("staff route patterns", () => {
  it("lists every staff page", () => {
    const pages = readdirSync("app/(staff)", { recursive: true, encoding: "utf8" })
      .filter((f) => f === "page.tsx" || f.endsWith("/page.tsx"))
      .map((f) => `/${f.slice(0, -"page.tsx".length)}`.replace(/(.)\/$/, "$1"));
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

    const response = timing.finish(new Response("the page"));
    expect(await response.text()).toBe("the page");
    await Promise.all(waiting);
    await pool.end();

    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toBe("page_timing");
    const line = log.mock.calls[0][1] as Record<string, unknown>;
    expect(line).toMatchObject({ route: "/roles/[roleId]", kind: "click", statements: 4, connections: 2 });
    expect(Object.keys(line).sort()).toEqual(["connections", "dbWaitMs", "kind", "longestChainMs", "route", "statements", "totalMs"]);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/SECRET|Sam|sam@|select/);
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

describe("the pipeline probe", () => {
  it("runs a few times a day, at a quarter past, church time", () => {
    // 2026-07-06 14:15 UTC is 09:15 in Chicago.
    expect(isProbeTick(Date.UTC(2026, 6, 6, 14, 15))).toBe(true);
    expect(isProbeTick(Date.UTC(2026, 6, 6, 14, 30))).toBe(false);
    expect(isProbeTick(Date.UTC(2026, 6, 6, 15, 15))).toBe(false);
    expect(isProbeTick(undefined)).toBe(false);
  });

  it("answers yes to all three against Postgres itself", async () => {
    expect(await probe(url)).toMatchObject({ sequentialOk: true, pipelinedOk: true, errorCaseOk: true, timedOut: false });
  });

  it("a database that cannot be reached is reported, not thrown", async () => {
    expect(await probe("postgres://nobody:nothing@127.0.0.1:1/none")).toMatchObject({ sequentialOk: false, pipelinedOk: false, errorCaseOk: false, code: "ECONNREFUSED" });
  });
});
