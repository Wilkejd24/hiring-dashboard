import { describe, expect, it } from "vitest";
import { keepSessionDue, msUntilSessionSlides, SESSION_DUE_KEY, SESSION_TTL_SECONDS, storedSessionDue } from "@/data/identity/session-times";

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

describe("the due time kept in the browser", () => {
  const now = NOW.getTime();
  const storage = (value: string | null = null) => {
    const kept = new Map(value === null ? [] : [[SESSION_DUE_KEY, value]]);
    return () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  };

  it("is read back until it passes", () => {
    const store = storage();
    keepSessionDue(store, now + 40 * 60_000);
    expect(storedSessionDue(store, now)).toBe(now + 40 * 60_000);
    expect(storedSessionDue(store, now + 40 * 60_000)).toBe(0);
  });

  it("asks when there is none, it can't be read, it is more than an hour off, or there is no storage", () => {
    for (const value of [null, "", "soon", String(now - 1), String(now + 61 * 60_000)]) expect(storedSessionDue(storage(value), now)).toBe(0);
    const none = () => {
      throw new Error("blocked");
    };
    expect(storedSessionDue(none, now)).toBe(0);
    expect(() => keepSessionDue(none, now)).not.toThrow();
  });
});
