import { describe, expect, it } from "vitest";
import { avatarTint, initials } from "../../components/display/avatar";

describe("avatar", () => {
  it("gives the same tint for the same id", () => {
    expect(avatarTint("0192-abc")).toEqual(avatarTint("0192-abc"));
  });
  it("uses the first letters of the first two words", () => {
    expect(initials("Ruth Ortega Smith")).toBe("RO");
    expect(initials("  sam ")).toBe("S");
    expect(initials("")).toBe("?");
    expect(initials("(Pastor) Bob")).toBe("PB");
  });
});
