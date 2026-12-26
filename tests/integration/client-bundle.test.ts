import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as z from "zod";
import { ZOD_EMAIL } from "../../data/core/email-format";

describe("browser bundle", () => {
  it("checks email addresses with zod's own pattern", () => {
    expect(ZOD_EMAIL.source).toBe(z.regexes.email.source);
    expect(ZOD_EMAIL.flags).toBe(z.regexes.email.flags);
  });

  it("keeps the browser helper files free of imports", () => {
    for (const file of [
      "core/email-format",
      "core/phone-format",
      "hiring/interview-types",
      "hiring/onboarding-labels",
      "hiring/scorecard-text",
      "hiring/setup-text",
    ]) {
      const source = readFileSync(path.join(process.cwd(), "data", `${file}.ts`), "utf8");
      expect(source, file).not.toMatch(/^import (?!type )/m);
    }
  });
});
