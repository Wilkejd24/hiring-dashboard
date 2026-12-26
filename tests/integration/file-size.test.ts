import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** The owner's rule (CLAUDE.md): every file has one job and at most 300 lines. */
const LIMIT = 300;
const LIST = "scripts/long-files.json";

/** Files that were longer when the rule was made, with the length each may not pass. The list only gets shorter. */
const allowed: Record<string, number> = JSON.parse(readFileSync(LIST, "utf8"));

const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "app", "components", "data", "src", "scripts", "tests", "worker.ts", "middleware.ts"], {
  encoding: "utf8",
  maxBuffer: 16 * 1024 * 1024,
})
  .split("\0")
  .filter((file) => /\.(ts|tsx|mjs|css)$/.test(file) && existsSync(file));

const lines = (file: string) => readFileSync(file, "utf8").replace(/\n$/, "").split("\n").length;

describe("file size", () => {
  it("finds the app's files", () => {
    expect(files.length).toBeGreaterThan(500);
  });

  it("keeps every file within 300 lines, or within its length on the list", () => {
    const tooLong = files
      .map((file) => ({ file, lines: lines(file), limit: allowed[file] ?? LIMIT }))
      .filter((entry) => entry.lines > entry.limit)
      .map((entry) => `${entry.file}: ${entry.lines} lines, at most ${entry.limit}. Split it by job.`);
    expect(tooLong).toEqual([]);
  });

  it("lists only files that are still too long", () => {
    const done = Object.keys(allowed).filter((file) => !existsSync(file) || lines(file) <= LIMIT);
    expect(done, `Take these off ${LIST}`).toEqual([]);
  });
});
