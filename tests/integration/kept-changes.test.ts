import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEPT_MAX_AGE_MS, olderKept, openKept, readKept, writeKept } from "@/components/unsaved-work/kept-copies";

/** A copy of unsaved setup typing older than the role's latest save is set aside, never restored or dropped by itself. */

const KEY = "role:r1:details";
const NOW = Date.UTC(2026, 11, 22, 12);
const SAVE = NOW - 60_000;
let full = false;

beforeEach(() => {
  full = false;
  // Object.keys on localStorage lists the stored names, so the stub keeps them as its own properties.
  const storage = Object.create({
    getItem(this: Record<string, string>, k: string) {
      return this[k] ?? null;
    },
    setItem(this: Record<string, string>, k: string, v: string) {
      if (full) throw new Error("full");
      this[k] = v;
    },
    removeItem(this: Record<string, string>, k: string) {
      delete this[k];
    },
  });
  vi.stubGlobal("window", { localStorage: storage });
  vi.useFakeTimers({ now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("kept setup copies against the role's latest save", () => {
  it("one begun from the latest save comes back to restore", () => {
    writeKept(KEY, "typed", SAVE);
    expect(openKept(KEY, SAVE)).toEqual({ current: "typed", older: [], held: false });
  });

  it("one begun before a later save is set aside, even when typed after it (a tab left open)", () => {
    writeKept(KEY, "typed", SAVE - 1);
    expect(openKept(KEY, SAVE)).toMatchObject({ current: undefined, older: [{ value: "typed", savedAt: NOW }], held: false });
    // New typing has its own place and doesn't touch it.
    writeKept(KEY, "new typing", SAVE);
    writeKept(KEY, undefined);
    expect(olderKept(KEY).map((c) => c.value)).toEqual(["typed"]);
    expect(openKept(KEY, SAVE).older).toHaveLength(1);
  });

  it("a copy kept before the base was recorded is judged by when it was kept", () => {
    writeKept(KEY, "old shape");
    expect(openKept(KEY, NOW - 1).current).toBe("old shape");
    expect(openKept(KEY, NOW + 1)).toMatchObject({ current: undefined, older: [{ value: "old shape" }] });
  });

  it("a copy that can't be moved stays where it is and is not to be written over", () => {
    writeKept(KEY, "typed", SAVE - 1);
    full = true;
    expect(openKept(KEY, SAVE)).toEqual({ current: undefined, older: [], held: true });
    expect(readKept(KEY)).toBe("typed");
  });

  it("set-aside copies expire after 7 days like any other", () => {
    writeKept(KEY, "typed", SAVE - 1);
    openKept(KEY, SAVE);
    vi.setSystemTime(NOW + KEPT_MAX_AGE_MS + 1);
    expect(olderKept(KEY)).toEqual([]);
  });
});
