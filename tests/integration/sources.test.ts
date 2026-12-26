import { describe, expect, it } from "vitest";
import { hostOf, normalizeSource, sourceFromReferrer, sourceLabel } from "@/data/hiring/sources";

describe("story 13.1: where applicants came from (pure)", () => {
  it("E13-REQ-01: normalizeSource lower-cases, keeps a-z 0-9 - _, cuts to 40, and empty is none", () => {
    expect(normalizeSource(" Indeed ")).toBe("indeed");
    expect(normalizeSource("LinkedIn<script>")).toBe("linkedinscript");
    expect(normalizeSource("a".repeat(60))).toBe("a".repeat(40));
    expect(normalizeSource("%%%")).toBe("");
    expect(normalizeSource(undefined)).toBe("");
    expect(normalizeSource(null)).toBe("");
    expect(normalizeSource(["Google_Jobs_Apply", "x"])).toBe("google_jobs_apply");
    expect(normalizeSource("my-board_2")).toBe("my-board_2");
  });

  it("E13-REQ-03: sourceLabel gives the list's label, Other (<value>) or null", () => {
    expect(sourceLabel("churchstaffing")).toBe("ChurchStaffing");
    expect(sourceLabel("Weekly-Bulletin")).toBe("Other (weekly-bulletin)");
    expect(sourceLabel("")).toBeNull();
    expect(sourceLabel(null)).toBeNull();
    expect(sourceLabel("Google_Jobs_Apply")).toBe("Google");
    expect(sourceLabel("website")).toBe("Church website");
    expect(sourceLabel("<b>x</b>")).toBe("Other (bxb)");
    expect(sourceLabel("a".repeat(100))).toBe(`Other (${"a".repeat(40)})`);
  });

  it("E13-REQ-02: sourceFromReferrer maps known hosts and their subdomains", () => {
    const own = hostOf("https://www.ccconbell.com");
    expect(own).toBe("www.ccconbell.com");
    const from = (url: string) => sourceFromReferrer(url, own);
    expect(from("https://www.indeed.com/viewjob?jk=1")).toBe("indeed");
    expect(from("https://uk.indeed.com/")).toBe("indeed");
    expect(from("https://www.linkedin.com/jobs")).toBe("linkedin");
    expect(from("https://lnkd.in/abc")).toBe("linkedin");
    expect(from("https://www.google.com/")).toBe("google");
    expect(from("https://www.google.co.uk/")).toBe("google");
    expect(from("https://m.facebook.com/")).toBe("facebook");
    expect(from("https://fb.com/")).toBe("facebook");
    expect(from("https://churchstaffing.com/x")).toBe("churchstaffing");
    expect(from("https://www.ministryjobs.com/")).toBe("ministryjobs");
    expect(from("https://churchjobs.net/")).toBe("churchjobsnet");
    expect(from("https://churchjobfinder.com/")).toBe("churchjobfinder");
    expect(from("https://churchleaders.com/jobs")).toBe("churchjobfinder");
    expect(from("https://ccconbell.com/careers")).toBe("website");
    expect(from("https://www.ccconbell.com/careers")).toBe("website");
  });

  it("E13-REQ-02: unknown, look-alike, empty and malformed referrers give no source", () => {
    const from = (url: string | null | undefined) => sourceFromReferrer(url, "www.ccconbell.com");
    expect(from("https://example.org/")).toBe("");
    expect(from("https://notindeed.com/")).toBe("");
    expect(from("https://indeed.com.evil.example/")).toBe("");
    expect(from("https://evilccconbell.com/")).toBe("");
    expect(from("https://google.evil.example/")).toBe("");
    expect(from("")).toBe("");
    expect(from(null)).toBe("");
    expect(from("not a url")).toBe("");
    expect(from("javascript:alert(1)")).toBe("");
    // No church website configured: the own-site rule is skipped.
    expect(sourceFromReferrer("https://www.ccconbell.com/", "")).toBe("");
  });
});
