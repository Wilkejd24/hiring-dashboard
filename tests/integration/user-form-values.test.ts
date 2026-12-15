import { describe, expect, it } from "vitest";
import { activeFromForm } from "@/app/(staff)/settings/users/form-values";

describe("retro A10: the deactivate form's active value", () => {
  it('"true" and "false" become booleans', () => {
    expect(activeFromForm("true")).toBe(true);
    expect(activeFromForm("false")).toBe(false);
  });

  it("a missing or odd value is passed on unchanged, never read as deactivate", () => {
    expect(activeFromForm(null)).toBeNull();
    expect(activeFromForm("yes")).toBe("yes");
    expect(activeFromForm("")).toBe("");
    expect(activeFromForm("TRUE")).toBe("TRUE");
  });
});
