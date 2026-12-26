import { describe, expect, it } from "vitest";
import { messageEmail } from "@/data/comms/email-body";
import { fillInValues, fillTemplate, unfilledFillIns } from "@/data/comms/fill-ins";

describe("E05-REQ-17: the message email (AD-27)", () => {
  const body = "Hi <b>Sam</b>,\nsee https://example.org/x?a=1&b=2\n\nSecond paragraph \"quoted\" & 'single'.";
  const mail = messageEmail("sam@example.org", "Subject <i>", body, "justin@example.org");

  it("the text part is the body exactly; to, subject and Reply-To set", () => {
    expect(mail).toMatchObject({ to: "sam@example.org", subject: "Subject <i>", text: body, replyTo: "justin@example.org" });
  });

  it("the HTML escapes markup and keeps paragraphs and line breaks", () => {
    expect(mail.html).toContain("Hi &lt;b&gt;Sam&lt;/b&gt;,<br>see https://example.org/x?a=1&amp;b=2");
    expect(mail.html).not.toContain("<b>");
    expect(mail.html).not.toMatch(/<a\b/);
    expect(mail.html.match(/<p style="margin/g)).toHaveLength(2);
    expect(mail.html).toContain("Second paragraph &quot;quoted&quot; &amp; &#39;single&#39;.");
  });

  it("looks like an ordinary email: no colours, card or header", () => {
    expect(mail.html).not.toMatch(/background|color:|border|#[0-9a-f]{6}|<img/i);
    expect(mail.html).not.toContain("Christ Community Church");
    expect(mail.html).toContain("font-size:15px");
    expect(mail.html).not.toContain("Roboto Mono");
  });

  it("CRLF and extra blank lines make the same paragraphs; no Reply-To when none is given", () => {
    const crlf = messageEmail("a@example.org", "s", "One\r\n\r\n\r\nTwo\r\nthree", null);
    expect(crlf.html.match(/<p style="margin/g)).toHaveLength(2);
    expect(crlf.html).toContain("Two<br>three");
    expect(crlf).not.toHaveProperty("replyTo");
  });
});

describe("fill-ins (E05-REQ-02, 04)", () => {
  const values = fillInValues({ personName: "  Sam  Rivera ", roleTitle: "Youth Pastor", senderName: "Justin Wilke" });

  it("fills the four allowed fill-ins, exact and case-sensitive", () => {
    expect(fillTemplate("{first name}|{full name}|{role title}|{sender name}|{First name}|{x}", values)).toBe(
      "Sam|Sam  Rivera|Youth Pastor|Justin Wilke|{First name}|{x}",
    );
  });

  it("lists what is still in braces, once each", () => {
    expect(unfilledFillIns("Hi {first name}, {first name} and {Role}")).toEqual(["{first name}", "{Role}"]);
    expect(unfilledFillIns("No braces here, or {}")).toEqual([]);
  });
});

describe("E05-REQ-17: blank lines holding spaces", () => {
  it("make one paragraph break with no stray <br>", () => {
    const { html } = messageEmail("a@example.org", "s", "One\n  \n\t\n\nTwo\n \nThree", null);
    expect(html.match(/<p style="margin/g)).toHaveLength(3);
    expect(html).not.toMatch(/>\s*<br>|<br>\s*</);
    expect(html).toContain(">One</p>");
    expect(html).toContain(">Two</p>");
  });
});
