import { describe, expect, it } from "vitest";
import { signInLinkEmail } from "@/src/identity/email-templates";

describe("REQ-01: the sign-in email header uses the app's sans type", () => {
  const { html } = signInLinkEmail("ana@example.com", "https://example.com/sign-in?token=abc");
  const header = html.match(/<p style="([^"]*)">Hiring dashboard<\/p>/);

  it("sets the header in the sans stack, 13px semibold Espresso", () => {
    expect(header).not.toBeNull();
    const style = header![1];
    expect(style).toMatch(/font-family:-apple-system,BlinkMacSystemFont,/);
    expect(style).toContain("font-size:13px");
    expect(style).toContain("font-weight:600");
    expect(style).toContain("color:#5F483D");
  });

  it("has no Roboto Mono, uppercase or letter spacing anywhere", () => {
    expect(html).not.toContain("Roboto Mono");
    expect(html).not.toMatch(/uppercase/i);
    expect(html).not.toMatch(/letter-spacing/i);
  });
});
