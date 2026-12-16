import { describe, expect, it } from "vitest";
import { cliftonDomain, describeResult, parseCliftonList, parseDisc, parseEnneagram, parseWorkingGeniusList, splitList } from "@/src/hiring/assessment-display";

describe("parseEnneagram", () => {
  it("reads types and wings in common spellings", () => {
    expect(parseEnneagram("3")).toEqual({ type: 3, wing: null });
    expect(parseEnneagram(" Type 3 ")).toEqual({ type: 3, wing: null });
    expect(parseEnneagram("3w4")).toEqual({ type: 3, wing: 4 });
    expect(parseEnneagram("3 W 2")).toEqual({ type: 3, wing: 2 });
    expect(parseEnneagram("type 9 wing 1")).toEqual({ type: 9, wing: 1 });
    expect(parseEnneagram(4)).toEqual({ type: 4, wing: null });
  });
  it("refuses what it cannot read", () => {
    for (const t of ["0", "10", "three", "3w7", "3w3", "", "x", null, undefined]) expect(parseEnneagram(t as never)).toBeNull();
  });
});

describe("parseDisc", () => {
  it("reads letters and words in order", () => {
    expect(parseDisc("D/I")).toEqual(["D", "I"]);
    expect(parseDisc("di")).toEqual(["D", "I"]);
    expect(parseDisc("s, c")).toEqual(["S", "C"]);
    expect(parseDisc("High D")).toEqual(["D"]);
    expect(parseDisc("Dominance / Influence")).toEqual(["D", "I"]);
    expect(parseDisc("D D")).toEqual(["D"]);
  });
  it("refuses what it cannot read", () => {
    for (const t of ["DISC", "x", "D/Q", "", "red", null]) expect(parseDisc(t as never)).toBeNull();
  });
});

describe("lists", () => {
  it("splits comma, semicolon and new-line lists", () => {
    expect(splitList("a, b; c / d\nf")).toEqual(["a", "b", "c / d", "f"]);
    expect(splitList(undefined)).toEqual([]);
  });
  it("reads Working Genius names, keeping unknown ones as typed", () => {
    expect(parseWorkingGeniusList("wonder, TENACITY, Banana")).toEqual({ names: ["Wonder", "Tenacity"], rest: ["Banana"] });
  });
  it("reads Clifton themes with numbering, case and a missing hyphen", () => {
    expect(parseCliftonList("1. achiever, 2) learner, #3 self assurance, Woo, Zorp")).toEqual({
      names: ["Achiever", "Learner", "Self-Assurance", "Woo"],
      rest: ["Zorp"],
    });
    expect(cliftonDomain("Learner")).toBe("Strategic Thinking");
    expect(cliftonDomain("Zorp")).toBeNull();
  });
});

describe("describeResult", () => {
  it("enneagram with wing", () => {
    expect(describeResult("enneagram", { type: 3, wing: 4 })).toMatchObject({ kind: "enneagram", type: 3, name: "Achiever", wing: 4 });
  });
  it("enneagram typed as text, and unreadable text as raw", () => {
    expect(describeResult("enneagram", { type: "3w2" } as never)).toMatchObject({ kind: "enneagram", type: 3, wing: 2 });
    expect(describeResult("enneagram", { type: "three-ish" } as never)).toEqual({ kind: "raw", text: "three-ish" });
  });
  it("DISC highlights the primary", () => {
    const m = describeResult("disc", { primary: "D", secondary: "I" });
    expect(m).toMatchObject({ kind: "disc" });
    expect((m as { styles: { letter: string; primary: boolean }[] }).styles.map((s) => [s.letter, s.primary])).toEqual([["D", true], ["I", false]]);
    expect(describeResult("disc", { primary: "purple" } as never)).toEqual({ kind: "raw", text: "purple" });
  });
  it("Working Genius rows", () => {
    const m = describeResult("working_genius", { geniuses: ["Wonder", "invention"], frustrations: ["Tenacity"] });
    expect(m).toMatchObject({ kind: "working_genius" });
    expect((m as { rows: { items: string[] }[] }).rows.map((r) => r.items)).toEqual([["Wonder", "Invention"], [], ["Tenacity"]]);
  });
  it("Clifton ranks and domains; unknown only is raw", () => {
    expect(describeResult("clifton_strengths", { themes: ["Achiever", "Woo"] })).toMatchObject({
      kind: "clifton",
      themes: [
        { rank: 1, name: "Achiever", domain: "Executing" },
        { rank: 2, name: "Woo", domain: "Influencing" },
      ],
    });
    expect(describeResult("clifton_strengths", { themes: ["Zorp"] })).toEqual({ kind: "raw", text: "Zorp" });
  });
  it("Other and empty", () => {
    expect(describeResult("other", { result: "Blue" }, "Colour test")).toEqual({ kind: "other", text: "Blue" });
    expect(describeResult("enneagram", {})).toBeNull();
    expect(describeResult("enneagram", undefined)).toBeNull();
  });
});

describe("loose stored values", () => {
  it("never throws on strings where lists are expected", () => {
    expect(describeResult("working_genius", { geniuses: "Wonder" } as never)).toMatchObject({ kind: "working_genius" });
    expect(describeResult("clifton_strengths", { themes: "Achiever, learner" } as never)).toMatchObject({ kind: "clifton" });
    expect(describeResult("enneagram", { type: null } as never)).toBeNull();
  });
  it("keeps typed text whole and does not read words as DISC", () => {
    expect(parseCliftonList("Achiever, R&D").rest).toEqual(["R&D"]);
    expect(parseDisc("is")).toBeNull();
    expect(describeResult("enneagram", { type: "Type 3", wing: "4" } as never)).toMatchObject({ type: 3, wing: 4 });
    expect(parseEnneagram("3" + " ".repeat(60000) + "x")).toBeNull();
  });
});
