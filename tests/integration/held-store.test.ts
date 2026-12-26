import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drop, dropCount, heldCount, keep, KEEP_MS, pictureFor, type Picture } from "@/components/page-changes/held-store";

/** Story 19.12: a picture of a page is let go of five minutes after the page was read, also in a tab that just sits. */

const picture = () => {
  const emptied = vi.fn();
  return { picture: { page: { replaceChildren: emptied } as unknown as HTMLElement, colors: [], dark: false } satisfies Picture, emptied };
};

describe("held pictures", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    drop();
    vi.useRealTimers();
  });

  it("are gone, contents and all, five minutes after the read, with nothing pressed", () => {
    const a = picture();
    keep("/today", a.picture, Date.now() - 60_000);
    vi.advanceTimersByTime(KEEP_MS - 60_001);
    expect(pictureFor("/today")).toBe(a.picture);
    vi.advanceTimersByTime(1);
    expect(pictureFor("/today")).toBeUndefined();
    expect(a.emptied).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("are all gone on a drop, and one older than that is never kept", () => {
    const [a, b] = [picture(), picture()];
    keep("/", a.picture, Date.now());
    const before = dropCount();
    drop();
    expect(heldCount()).toBe(0);
    expect(a.emptied).toHaveBeenCalled();
    expect(dropCount()).toBe(before + 1);
    keep("/", b.picture, Date.now() - KEEP_MS);
    expect(heldCount()).toBe(0);
  });
});
