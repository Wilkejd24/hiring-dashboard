// Guards the Playwright specs against sharing a role title or a user name. They run in one database in
// one run, so two specs that create the same name collide in a full run (Epic 6 retro F-R1, F-R2; A2).
// This test reads files only. It finds titles passed to any helper with "role" in its name, and values
// filled into a "Role title", "Title" or "Full name" field.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = path.resolve(__dirname, "../e2e");
const specs = readdirSync(dir).filter((f) => f.endsWith(".spec.ts"));

function names(source: string): Set<string> {
  const found = new Set<string>();
  // Top-level `const ROLE = "..."` style constants that name a role.
  for (const m of source.matchAll(/^const [A-Z_]*ROLE[A-Z_]* = "([^"$]+)"/gm)) found.add(`title:${m[1]}`);
  for (const m of source.matchAll(/\w*[Rr]ole\w*\(\s*\w+\s*,\s*"([^"$]+)"/g)) found.add(`title:${m[1]}`);
  // A new-role dialog's Title field (other "Title" fields belong to steps and tasks).
  for (const m of source.matchAll(/[^\n]*[Rr]ole[^\n]*getByLabel\("(?:Role title|Title)"[^)]*\)\.fill\("([^"$]+)"\)/g)) found.add(`title:${m[1]}`);
  for (const m of source.matchAll(/getByLabel\("(?:Full name|Display name)"[^)]*\)\.fill\("([^"$]+)"\)/g)) found.add(`user:${m[1]}`);
  return found;
}

describe("e2e specs", () => {
  it("find role titles and user names (so the scan below is not silently empty)", () => {
    const all = specs.flatMap((f) => [...names(readFileSync(path.join(dir, f), "utf8"))]);
    expect(all.length).toBeGreaterThan(25);
  });

  it("do not share a role title or a user name", () => {
    const owners = new Map<string, string[]>();
    for (const f of specs) {
      for (const n of names(readFileSync(path.join(dir, f), "utf8"))) owners.set(n, [...(owners.get(n) ?? []), f]);
    }
    const shared = [...owners].filter(([, files]) => files.length > 1).map(([n, files]) => `${n} in ${files.join(", ")}`);
    expect(shared).toEqual([]);
  });
});
