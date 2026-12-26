import { describe, expect, it } from "vitest";
import { linkDescription } from "@/data/hiring/description";

/** The job link card's words, the same on the public page and the staff preview. */
describe("linkDescription", () => {
  const publicDescription = "## Duties\n\nLead **Sunday** worship.";

  it("is the role's line when there is one, else the description's start, else the plain sentence", () => {
    expect(linkDescription({ listingHook: "Our own line.", publicDescription })).toBe("Our own line.");
    expect(linkDescription({ listingHook: null, publicDescription })).toBe("Duties Lead Sunday worship.");
    expect(linkDescription({ listingHook: null, publicDescription: "" })).toBe("Open position at Christ Community Church.");
  });
});
