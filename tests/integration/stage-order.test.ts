import { describe, expect, it } from "vitest";
import { moveStage } from "@/data/hiring/setup-definition";

/** Story "Staff app usability pass" REQ-01, REQ-02: the stage editor's reorder helper. */
describe("moveStage", () => {
  const list = ["a", "b", "c", "d"] as const;

  it("moves an item down", () => {
    expect(moveStage(list, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveStage(list, 1, 2)).toEqual(["a", "c", "b", "d"]);
  });

  it("moves an item up", () => {
    expect(moveStage(list, 3, 1)).toEqual(["a", "d", "b", "c"]);
    expect(moveStage(list, 2, 1)).toEqual(["a", "c", "b", "d"]);
  });

  it("moves an item to either end", () => {
    expect(moveStage(list, 1, 0)).toEqual(["b", "a", "c", "d"]);
    expect(moveStage(list, 0, 3)).toEqual(["b", "c", "d", "a"]);
    expect(moveStage(list, 3, 0)).toEqual(["d", "a", "b", "c"]);
  });

  it("returns a copy for the same index", () => {
    const result = moveStage(list, 2, 2);
    expect(result).toEqual([...list]);
    expect(result).not.toBe(list);
  });

  it("returns a copy for an out-of-range index", () => {
    for (const [from, to] of [
      [-1, 2],
      [4, 0],
      [0, 4],
      [1, -1],
      [0.5, 2],
    ]) {
      const result = moveStage(list, from, to);
      expect(result).toEqual([...list]);
      expect(result).not.toBe(list);
    }
  });

  it("does not change the input", () => {
    const input = ["a", "b", "c"];
    moveStage(input, 0, 2);
    expect(input).toEqual(["a", "b", "c"]);
  });
});
