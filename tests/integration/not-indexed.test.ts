import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import nextConfig from "@/next.config";
import { isLaunchChecked } from "@/src/identity/session";
import { connectionStringFor } from "@/src/platform/connection";

describe("E01-REQ-16 / INV-3 not indexed", () => {
  it("sends X-Robots-Tag noindex on every app route", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/:path*");
    expect(all?.headers).toContainEqual({ key: "X-Robots-Tag", value: "noindex, nofollow" });
  });

  it("sends X-Robots-Tag noindex on static files served by Cloudflare", async () => {
    const file = await readFile("public/_headers", "utf8");
    expect(file).toMatch(/^\/\*\n\s+X-Robots-Tag: noindex, nofollow$/m);
  });

  it("robots.txt disallows everything, except /jobs for the link-preview bots (E12-REQ-09)", () => {
    const rules = robots().rules as { userAgent: string | string[]; allow?: string; disallow?: string }[];
    expect(rules[0]).toEqual({ userAgent: "*", disallow: "/" });
    expect(rules).toHaveLength(2);
    expect(rules[1]).toMatchObject({ allow: "/jobs", disallow: "/" });
  });
});

describe("E01-REQ-15 launch check setting", () => {
  it.each([
    ["unset", undefined, false],
    ["blank", "  ", false],
    ["not a date", "yes", false],
    ["an impossible date", "2026-13-40", false],
    ["February 30", "2026-02-30", false],
    ["another format", "12/20/2026", false],
    ["a date and time", "2026-12-20T00:00:00Z", false],
    ["a valid date", "2026-12-20", true],
    ["a valid date with spaces", " 2027-01-15 ", true],
  ])("%s: the banner stays unless it is a real YYYY-MM-DD date", (_case, value, checked) => {
    expect(isLaunchChecked(value)).toBe(checked);
  });
});

describe("INV-10 encrypted database connection", () => {
  it("requires verified TLS for any database off this machine", () => {
    expect(connectionStringFor("postgres://u:p@ep-x.neon.tech/db")).toContain("sslmode=verify-full");
    expect(connectionStringFor("postgres://u:p@ep-x.neon.tech/db?sslmode=disable")).toContain("sslmode=verify-full");
    expect(connectionStringFor("postgres://u:p@ep-x.neon.tech/db?sslmode=require")).toContain("sslmode=require");
  });

  it("leaves local connections alone", () => {
    expect(connectionStringFor("postgres://u:p@localhost:5432/db")).toBe("postgres://u:p@localhost:5432/db");
  });
});
