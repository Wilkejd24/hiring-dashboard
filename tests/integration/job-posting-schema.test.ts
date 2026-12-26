import { describe, expect, it } from "vitest";
import { CHURCH } from "@/data/core/church";
import { descriptionHtml } from "@/data/hiring/description";
import { jobPostingJsonLd, jsonLdScript } from "@/data/hiring/job-posting-schema";

const ORIGIN = "https://hiring.example.org";
const JOB = {
  id: "0190a3f2-1111-7222-8333-444455556666",
  title: "Worship Director",
  publicDescription: "## Duties\n- Lead **Sunday** worship\n- Train volunteers\n\nSee [our site](https://example.org).",
  employmentType: "full_time" as const,
  location: "Main campus",
  applyBy: null as string | null,
  payMin: null as number | null,
  payMax: null as number | null,
  payUnit: null as "hour" | "week" | "month" | "year" | null,
  openedAt: new Date("2026-12-10T15:00:00Z"),
  updatedAt: new Date("2026-12-12T09:00:00Z"),
};

describe("E12-REQ-12 jobPostingJsonLd", () => {
  it("builds a JobPosting with the mapped type, location, organization and apply flag", () => {
    const data = jobPostingJsonLd(JOB, CHURCH, ORIGIN)!;
    expect(data).toMatchObject({
      "@context": "https://schema.org",
      "@type": "JobPosting",
      title: "Worship Director",
      datePosted: "2026-12-10",
      employmentType: "FULL_TIME",
      directApply: true,
      url: `${ORIGIN}/jobs/${JOB.id}`,
      hiringOrganization: { "@type": "Organization", name: "Christ Community Church - RCA", sameAs: "https://www.ccconbell.com", logo: `${ORIGIN}/church-logo.png` },
      identifier: { "@type": "PropertyValue", name: "Christ Community Church - RCA", value: JOB.id },
      jobLocation: {
        "@type": "Place",
        address: { "@type": "PostalAddress", streetAddress: "13400 Bell Road", addressLocality: "Lemont", addressRegion: "IL", postalCode: "60439", addressCountry: "US" },
      },
    });
    expect(data).not.toHaveProperty("jobLocationType");
    const html = data.description as string;
    expect(html).toContain("<h3>Duties</h3>");
    expect(html).toContain("<li>Lead <strong>Sunday</strong> worship</li>");
    expect(html).toContain('<a href="https://example.org/" rel="nofollow noopener">our site</a>');
  });

  it.each([
    ["full_time", "FULL_TIME"],
    ["part_time", "PART_TIME"],
    ["contract", "CONTRACTOR"],
    ["temporary", "TEMPORARY"],
    ["internship", "INTERN"],
  ] as const)("maps %s to %s", (from, to) => {
    expect(jobPostingJsonLd({ ...JOB, employmentType: from }, CHURCH, ORIGIN)).toMatchObject({ employmentType: to });
  });

  it("leaves out the type when it is not set, and falls back to the update date when never opened", () => {
    const data = jobPostingJsonLd({ ...JOB, employmentType: null, openedAt: null }, CHURCH, ORIGIN)!;
    expect(data).not.toHaveProperty("employmentType");
    expect(data.datePosted).toBe("2026-12-12");
  });

  it("uses TELECOMMUTE and the country for a Remote role, with no jobLocation", () => {
    for (const location of ["Remote", "  remote ", "REMOTE"]) {
      const data = jobPostingJsonLd({ ...JOB, location }, CHURCH, ORIGIN)!;
      expect(data).toMatchObject({ jobLocationType: "TELECOMMUTE", applicantLocationRequirements: { "@type": "Country", name: "US" } });
      expect(data).not.toHaveProperty("jobLocation");
    }
    expect(jobPostingJsonLd({ ...JOB, location: "Remote office" }, CHURCH, ORIGIN)).toHaveProperty("jobLocation");
  });

  it("returns null when the description renders to nothing", () => {
    expect(jobPostingJsonLd({ ...JOB, publicDescription: "![](https://e.org/x.png)" }, CHURCH, ORIGIN)).toBeNull();
  });

  it("returns null when the church street or country is empty", () => {
    expect(jobPostingJsonLd(JOB, { ...CHURCH, address: { ...CHURCH.address, street: " " } }, ORIGIN)).toBeNull();
    expect(jobPostingJsonLd(JOB, { ...CHURCH, address: { ...CHURCH.address, country: "" } }, ORIGIN)).toBeNull();
  });

  it("keeps the script valid and inert for a hostile title and description", () => {
    const data = jobPostingJsonLd({ ...JOB, title: "</script><b>x</b>", publicDescription: "<script>alert(1)</script> [x](javascript:alert(1)) ![i](https://e.org/x.png)" }, CHURCH, ORIGIN)!;
    const script = jsonLdScript(data);
    expect(script).not.toContain("<");
    expect(JSON.parse(script)).toEqual(JSON.parse(JSON.stringify(data)));
    expect(JSON.parse(script).title).toBe("</script><b>x</b>");
    const html = data.description as string;
    expect(html).not.toMatch(/<script|<img|href="javascript/i);
    expect(html).toContain("&#x3C;script>alert(1)&#x3C;/script>");
  });
});

describe("descriptionHtml", () => {
  it("only emits allowlisted tags and safe links", () => {
    const html = descriptionHtml(
      ["# Big", "", "> quote", "", "```", "code", "```", "", "| a | b |", "|---|---|", "| 1 | 2 |", "", "[a](https://x.org) [b](mailto:j@x.org?bcc=e@x.org) [c](data:text/html,x) www.example.org", "", "1. one", "2. two"].join("\n"),
    );
    const tags = new Set([...html.matchAll(/<([a-z0-9]+)[\s>/]/gi)].map((m) => m[1]!.toLowerCase()));
    for (const tag of tags) expect(["p", "br", "h3", "h4", "strong", "em", "ul", "ol", "li", "a"]).toContain(tag);
    expect(html).toContain('<a href="https://x.org/" rel="nofollow noopener">a</a>');
    expect(html).toContain('href="mailto:j@x.org"');
    expect(html).not.toContain("bcc");
    expect(html).not.toContain("data:");
    expect(html).toContain("<h3>Big</h3>");
  });
});

describe("E13-REQ-23 validThrough and baseSalary", () => {
  it("adds the end of the apply-by day in church time, with winter and summer offsets", () => {
    const winter = jobPostingJsonLd({ ...JOB, applyBy: "2027-01-15" }, CHURCH, ORIGIN)!;
    expect(winter.validThrough).toBe("2027-01-15T23:59:59-06:00");
    const summer = jobPostingJsonLd({ ...JOB, applyBy: "2027-07-01" }, CHURCH, ORIGIN)!;
    expect(summer.validThrough).toBe("2027-07-01T23:59:59-05:00");
  });

  it("adds baseSalary as numbers: a range, or one amount", () => {
    const range = jobPostingJsonLd({ ...JOB, payMin: 18, payMax: 22, payUnit: "hour" }, CHURCH, ORIGIN)!;
    expect(range.baseSalary).toEqual({
      "@type": "MonetaryAmount",
      currency: "USD",
      value: { "@type": "QuantitativeValue", minValue: 18, maxValue: 22, unitText: "HOUR" },
    });
    const single = jobPostingJsonLd({ ...JOB, payMin: 52000, payMax: null, payUnit: "year" }, CHURCH, ORIGIN)!;
    expect(single.baseSalary).toEqual({
      "@type": "MonetaryAmount",
      currency: "USD",
      value: { "@type": "QuantitativeValue", value: 52000, unitText: "YEAR" },
    });
  });

  it("leaves both out when not set, and changes nothing else", () => {
    const plain = jobPostingJsonLd(JOB, CHURCH, ORIGIN)!;
    expect(plain).not.toHaveProperty("validThrough");
    expect(plain).not.toHaveProperty("baseSalary");
    const full = jobPostingJsonLd({ ...JOB, applyBy: "2027-01-15", payMin: 18, payMax: 22, payUnit: "hour" }, CHURCH, ORIGIN)!;
    const rest = { ...full };
    delete rest.validThrough;
    delete rest.baseSalary;
    expect(rest).toEqual(plain);
  });
});
