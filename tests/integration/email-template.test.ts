import { describe, expect, it } from "vitest";
import { requestedTimeEmail } from "@/src/comms/interview-emails";
import { signInLinkEmail } from "@/src/identity/email-templates";

const BRANDED = /background|#[0-9a-f]{6}|<img|max-width|Roboto Mono|uppercase|letter-spacing/i;

describe("REQ-01: the emails look like ordinary emails", () => {
  it("the sign-in email has an ordinary link and no colours or header", () => {
    const { html } = signInLinkEmail("ana@example.com", "https://example.com/sign-in?token=abc&x=1");
    expect(html).toContain('<a href="https://example.com/sign-in?token=abc&amp;x=1">Sign in</a>');
    expect(html).not.toMatch(BRANDED);
    expect(html).not.toMatch(/color:|border|Hiring dashboard</);
  });

  it("the staff requested-time email has a plain Confirm button and an ordinary link", () => {
    const { html } = requestedTimeEmail({
      candidateName: "Sam <Rivera>",
      roleTitle: "Organist",
      typeName: null,
      title: "Interview",
      lengthMinutes: 30,
      startsAt: new Date("2027-03-09T20:00:00Z"),
      confirmUrl: "https://example.com/confirm",
      profileUrl: "https://example.com/profile",
    });
    expect(html).toMatch(/<a href="https:\/\/example.com\/confirm" style="[^"]*border:1px solid;[^"]*color:inherit;[^"]*">Confirm<\/a>/);
    expect(html).toContain('<a href="https://example.com/profile">Offer other times</a>');
    expect(html).toContain("Sam &lt;Rivera&gt;");
    expect(html).not.toMatch(BRANDED);
    expect(html).not.toContain("Christ Community Church");
  });
});
