import { describe, expect, it } from "vitest";
import { reviewQueue } from "@/data/hiring/review-queue";

const row = (id: string, day: number, fresh = true) => ({ id, createdAt: new Date(Date.UTC(2026, 11, day)), fresh });
const isNew = (r: { fresh: boolean }) => r.fresh;

describe("Review's order (story 18.2)", () => {
  const rows = [row("c", 3), row("a", 1), row("b", 2), row("d", 4, false)];

  it("starts with the oldest new applicant", () => {
    expect(reviewQueue(rows, isNew, null).waiting.map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  it("goes to the next new one after the person on screen, whether or not they are still new", () => {
    expect(reviewQueue(rows, isNew, "a")).toMatchObject({ next: { id: "b" }, remaining: 2 });
    const moved = [row("c", 3), row("a", 1, false), row("b", 2), row("d", 4, false)];
    expect(reviewQueue(moved, isNew, "a")).toMatchObject({ current: { id: "a" }, next: { id: "b" }, remaining: 2 });
  });

  it("does not wrap to a skipped person: the end is the end, and they are still waiting", () => {
    const queue = reviewQueue(rows, isNew, "c");
    expect(queue.next).toBeNull();
    expect(queue.remaining).toBe(0);
    expect(queue.waiting).toHaveLength(3);
  });

  it("has no current person for an address that is not on this role", () => {
    expect(reviewQueue(rows, isNew, "zz").current).toBeNull();
  });
});
