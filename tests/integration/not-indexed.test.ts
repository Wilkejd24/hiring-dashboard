import { readFile } from "node:fs/promises";
import { describe, expect, it, onTestFinished } from "vitest";
import robots from "@/app/robots";
import nextConfig from "@/next.config";
import { isLaunchChecked } from "@/data/identity/session";
import { connectionStringFor } from "@/data/platform/connection";

describe("E01-REQ-16 / INV-3 not indexed", () => {
  it("sends X-Robots-Tag noindex on every app route except the job pages (E12-REQ-10)", async () => {
    const rules = await nextConfig.headers!();
    const noindex = rules.filter((r) => r.headers.some((h) => h.key === "X-Robots-Tag" && h.value === "noindex, nofollow"));
    // "/" and everything except the indexable paths.
    const general = noindex.find((r) => r.source.startsWith("/:path("))!;
    const pattern = new RegExp(`^/${general.source.slice("/:path(".length, -1)}$`);
    const indexable = ["/jobs", "/jobs/", "/jobs/0190a3f2-1111-7222-8333-444455556666", "/jobs/opengraph-image", "/jobs/0190a3f2-1111-7222-8333-444455556666/opengraph-image", "/sitemap.xml"];
    for (const path of indexable) expect(pattern.test(path), path).toBe(false);
    const hidden = [
      "/",
      "/sign-in",
      "/my",
      "/my/steps/1",
      "/roles",
      "/roles/0190a3f2-1111-7222-8333-444455556666/preview",
      "/roles/0190a3f2-1111-7222-8333-444455556666/preview/share-image",
      "/jobs/0190a3f2-1111-7222-8333-444455556666/apply",
      "/embed/jobs",
      "/r/abc",
      "/files/abc",
      "/api/auth/get-session",
      "/robots.txt",
      "/jobsx",
      "/sitemap.xml.bak",
    ];
    for (const path of hidden) expect(pattern.test(path), path).toBe(true);
    // The other security headers stay on every path.
    const all = rules.find((r) => r.source === "/:path*")!;
    expect(all.headers.map((h) => h.key).sort()).toEqual(["Referrer-Policy", "Strict-Transport-Security", "X-Content-Type-Options"]);
  });

  it("robots.txt allows /jobs and the sitemap, disallows the rest, and names the sitemap (E12-REQ-10)", async () => {
    const before = process.env.BETTER_AUTH_URL;
    process.env.BETTER_AUTH_URL = "https://hiring.example.org";
    onTestFinished(() => {
      if (before === undefined) delete process.env.BETTER_AUTH_URL;
      else process.env.BETTER_AUTH_URL = before;
    });
    expect(await robots()).toEqual({
      rules: [{ userAgent: "*", allow: ["/jobs", "/sitemap.xml", "/church-logo.png"], disallow: "/" }],
      sitemap: "https://hiring.example.org/sitemap.xml",
    });
  });
});

describe("static files (Cloudflare _headers)", () => {
  it("noindexes every static file except the church logo", async () => {
    const text = await readFile("public/_headers", "utf8");
    const blocks = text.split(/\n(?=\S)/).filter((b) => !b.startsWith("#"));
    const all = blocks.find((b) => b.startsWith("/*"))!;
    expect(all).toContain("X-Robots-Tag: noindex, nofollow");
    const logo = blocks.find((b) => b.startsWith("/church-logo.png"))!;
    expect(logo.split("\n").map((l) => l.trim())).toContain("! X-Robots-Tag");
    expect(blocks.filter((b) => b.includes("! X-Robots-Tag"))).toHaveLength(1);
    // Cloudflare applies rules in file order: the detach must come after the rule that adds the header.
    expect(blocks.indexOf(logo)).toBeGreaterThan(blocks.indexOf(all));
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
