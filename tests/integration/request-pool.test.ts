import { describe, expect, it } from "vitest";
import { REQUEST_POOL } from "@/data/platform/db";

/**
 * On Workers each request gets its own pool over Hyperdrive. Its clients must never be ended by the pool: ending one
 * closed its socket under pg-cloudflare's pending read, which then failed with no listener and logged
 * `unhandledRejection: TypeError` ("This socket has been closed") for every closed connection. The runtime closes the
 * sockets when the request ends.
 */
describe("the per-request pool on Workers", () => {
  it("reuses its clients and never ends them itself (no maxUses, no idle timeout)", () => {
    expect(REQUEST_POOL.maxUses).toBeUndefined();
    expect(REQUEST_POOL.idleTimeoutMillis).toBe(0);
    expect(REQUEST_POOL.max).toBeGreaterThanOrEqual(6); // the profile reads six things in parallel
  });
});
