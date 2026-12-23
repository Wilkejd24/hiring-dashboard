import { describe, expect, it } from "vitest";
import { msUntilSessionSlides, SESSION_TTL_SECONDS } from "@/src/identity/session-times";

/** Perf: the keep-alive waits exactly as long as the auth route would have done nothing (E01-REQ-06). */
const NOW = new Date("2026-12-22T18:00:00Z");
const slidAgo = (minutes: number) => ({ session: { expiresAt: new Date(NOW.getTime() - minutes * 60_000 + SESSION_TTL_SECONDS * 1000).toISOString() } });

describe("msUntilSessionSlides", () => {
  it("is what is left of the hour since the session last slid", () => {
    expect(msUntilSessionSlides(slidAgo(0), NOW.toUTCString())).toBe(60 * 60_000);
    expect(msUntilSessionSlides(slidAgo(45), NOW.toUTCString())).toBe(15 * 60_000);
  });

  it("is nothing when it is due, or when the answer can't be read", () => {
    for (const answer of [slidAgo(60), slidAgo(600), null, {}, { session: { expiresAt: "?" } }]) {
      expect(msUntilSessionSlides(answer, NOW.toUTCString())).toBe(0);
    }
    expect(msUntilSessionSlides(slidAgo(0), null)).toBe(0);
  });
});
