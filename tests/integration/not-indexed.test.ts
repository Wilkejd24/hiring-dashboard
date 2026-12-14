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

  it("robots.txt disallows everything", () => {
    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });
});

describe("E01-REQ-15 launch check setting", () => {
  it("counts as unset when empty", () => {
    expect(isLaunchChecked(undefined)).toBe(false);
    expect(isLaunchChecked("  ")).toBe(false);
    expect(isLaunchChecked("2027-01-15")).toBe(true);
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
