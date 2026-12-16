import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";
import { buttonSnippet, iframeSnippet, publicOrigin } from "@/app/(staff)/settings/website/kit";

type Rule = { source: string; headers: { key: string; value: string }[] };

async function headersFor(path: string) {
  const rules = (await nextConfig.headers!()) as Rule[];
  const applied: Record<string, string[]> = {};
  for (const rule of rules) {
    const re = new RegExp(`^${rule.source.replace(/:path\*/g, ".*").replace(/:path\((.*)\)$/, "(?<p>$1)")}$`);
    if (!re.test(path)) continue;
    for (const h of rule.headers) (applied[h.key] ??= []).push(h.value);
  }
  return applied;
}

describe("E13-REQ-11 framing headers", () => {
  it("lets only the church site frame /embed/jobs", async () => {
    const h = await headersFor("/embed/jobs");
    expect(h["Content-Security-Policy"]).toHaveLength(1);
    expect(h["Content-Security-Policy"]![0]).toMatch(/^frame-ancestors 'self' https:\/\/www\.ccconbell\.com /);
    expect(h["Content-Security-Policy"]![0]).not.toContain("*)");
    expect(h["Content-Security-Policy"]![0]).not.toMatch(/frame-ancestors \*/);
    expect(h["X-Frame-Options"]).toBeUndefined();
    expect(h["X-Robots-Tag"]).toEqual(["noindex, nofollow"]);
  });

  it.each(["/", "/jobs", "/jobs/abc", "/roles", "/settings/website", "/sign-in", "/embed/jobs/x", "/embed/jobsx", "/my/open/t"])("%s refuses other sites", async (path) => {
    const h = await headersFor(path);
    expect(h["Content-Security-Policy"]).toEqual(["frame-ancestors 'self'"]);
    expect(h["X-Frame-Options"]).toEqual(["SAMEORIGIN"]);
    // E12-REQ-10: the careers list and job pages may be indexed; every other path says noindex.
    expect(h["X-Robots-Tag"]).toEqual(path === "/jobs" || path === "/jobs/abc" ? undefined : ["noindex, nofollow"]);
    expect(h["Strict-Transport-Security"]).toHaveLength(1);
  });

  it("leaves /files/<token> its own Content-Security-Policy", async () => {
    const h = await headersFor("/files/abc");
    expect(h["Content-Security-Policy"]).toBeUndefined();
    expect(h["X-Frame-Options"]).toEqual(["SAMEORIGIN"]);
  });
});

describe("E13-REQ-12 snippets", () => {
  it("uses the configured origin only", () => {
    expect(publicOrigin("https://hire.example.org/")).toBe("https://hire.example.org");
    expect(publicOrigin("")).toBeNull();
    expect(publicOrigin("nonsense")).toBeNull();
  });
  it("builds the button and iframe", () => {
    expect(buttonSnippet("https://h.example")).toContain('href="https://h.example/jobs?source=website"');
    expect(buttonSnippet("https://h.example")).toContain("#A65A31");
    expect(buttonSnippet("https://h.example")).not.toContain("<script");
    expect(iframeSnippet("https://h.example", "")).toContain('src="https://h.example/embed/jobs"');
    expect(iframeSnippet("https://h.example", "Worship & Arts")).toContain('src="https://h.example/embed/jobs?department=Worship%20%26%20Arts"');
  });
});
