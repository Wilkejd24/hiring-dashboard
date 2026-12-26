import { describe, expect, it } from "vitest";
import { retryRule, SAFE_RETRY_WINDOW_MS, STALE_SENDING_MS } from "@/data/comms/model";

/** Story 6.10: when a message may be retried with its key, only resent after confirming, or not at all. */
describe("retryRule", () => {
  const now = new Date("2026-12-15T18:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const MIN = 60_000;
  const HOUR = 60 * MIN;

  it("the window is 23 hours, inside Resend's 24-hour key window, and longer than the stale limit", () => {
    expect(SAFE_RETRY_WINDOW_MS).toBe(23 * HOUR);
    expect(SAFE_RETRY_WINDOW_MS).toBeLessThan(24 * HOUR);
    expect(STALE_SENDING_MS).toBe(10 * MIN);
  });

  it.each([
    ["Sending 9 minutes", 9 * MIN, "none"],
    ["Sending 10 minutes", 10 * MIN, "retry"],
    ["Sending 22 h 59 min", 23 * HOUR - MIN, "retry"],
    ["Sending 23 h less 1 ms", 23 * HOUR - 1, "retry"],
    ["Sending 23 hours", 23 * HOUR, "confirm"],
    ["Sending 30 hours", 30 * HOUR, "confirm"],
  ] as const)("%s → %s", (_label, age, expected) => {
    expect(retryRule("sending", ago(age), ago(age), now)).toBe(expected);
  });

  it("a Failed message is always retried; a Sent one never", () => {
    for (const age of [0, 11 * MIN, 30 * HOUR]) {
      expect(retryRule("failed", ago(age), ago(age), now)).toBe("retry");
      expect(retryRule("sent", ago(age), ago(age), now)).toBe("none");
    }
  });

  it("the window counts from creation: a recent same-key retry of a 25-hour-old message still needs confirming", () => {
    // Sent at hour 0, retried with the same key at hour 22, stuck again: Resend may forget the key at hour 24.
    expect(retryRule("sending", ago(2 * HOUR), ago(25 * HOUR), now)).toBe("confirm");
    expect(retryRule("sending", ago(5 * MIN), ago(25 * HOUR), now)).toBe("none");
  });
});
