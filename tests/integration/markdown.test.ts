import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { JobMarkdown } from "@/components/display/markdown";
import { descriptionText } from "@/data/hiring/description";

const html = (source: string) => renderToStaticMarkup(createElement(JobMarkdown, { source }));

describe("E12-REQ-01 JobMarkdown is safe", () => {
  it("shows raw HTML as text, with no element or handler", () => {
    const out = html('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\ntext <b onclick="x()">b</b>');
    expect(out).not.toMatch(/<script|<img|<b[ >]/i);
    expect(out).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(out).toContain("onerror=alert(1)");
  });

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
    "vbscript:x",
    "//evil.example/x",
    "/relative",
    "#frag",
    "tel:+15555550100",
    "file:///etc/passwd",
  ])("renders a link to %j as plain text", (url) => {
    const out = html(`[x](<${url}>) and [y](${url.replace(/\s/g, "%20")})`);
    expect(out).not.toContain("<a");
    expect(out).not.toMatch(/href=/i);
    expect(out).toContain("x");
  });

  it("links reference-style javascript: urls as text too", () => {
    const out = html("[x][1]\n\n[1]: javascript:alert(1)");
    expect(out).not.toContain("<a");
  });

  it("allows http, https and mailto with rel nofollow noopener and no target", () => {
    const out = html("[a](https://example.org/x) [b](http://example.org) [c](mailto:jobs@example.org)");
    expect((out.match(/<a /g) ?? []).length).toBe(3);
    expect(out).toContain('rel="nofollow noopener"');
    expect(out).not.toContain("target=");
  });

  it("never emits an element outside the allowlist", () => {
    const nasty = [
      "![img](https://example.org/x.png)",
      "> quote",
      "```\ncode\n```",
      "`inline`",
      "| a | b |\n|---|---|\n| 1 | 2 |",
      "~~gone~~",
      "---",
      "- [ ] task",
      "text[^1]\n\n[^1]: note",
      "<iframe src=//x></iframe>",
      "<style>*{}</style>",
      "<svg onload=alert(1)>",
      "<!-- c -->",
      "<details><summary>s</summary></details>",
    ].join("\n\n");
    const tags = new Set([...html(nasty).matchAll(/<([a-z0-9]+)[\s>/]/gi)].map((m) => m[1].toLowerCase()));
    for (const tag of tags) expect(["div", "p", "br", "h3", "h4", "strong", "em", "ul", "ol", "li", "a"]).toContain(tag);
  });
});

describe("E12-REQ-01/02 formatting", () => {
  it("renders headings, lists, strong, em and autolinks", () => {
    const out = html("## Duties\n- One\n- Two\n\n**Key** *note* https://example.org");
    expect(out).toContain("<h3");
    expect(out).toContain("Duties");
    expect((out.match(/<li/g) ?? []).length).toBe(2);
    expect(out).toContain("<strong");
    expect(out).toMatch(/<em class="[^"]*not-italic/);
    expect(out).toMatch(/<a href="https:\/\/example.org\/"[^>]*rel="nofollow noopener"/);
  });

  it("maps # and ## to h3 and ### or deeper to h4, never h1 or h2", () => {
    const out = html("# Big\n\n## Mid\n\n### Small\n\n###### Tiny");
    expect(out).not.toMatch(/<h[1256]/);
    expect((out.match(/<h3/g) ?? []).length).toBe(2);
    expect((out.match(/<h4/g) ?? []).length).toBe(2);
  });

  it("keeps single line breaks and bullet lines of old plain text", () => {
    const out = html("Line one\nLine two\n• Item A\n• Item B");
    expect((out.match(/<br\/?>/g) ?? []).length).toBe(3);
    expect(out).toContain("• Item A");
  });

  it("renders alt text for images and plain paragraphs for code, quotes and tables", () => {
    const out = html("![a logo](https://example.org/x.png)\n\n> quoted\n\n```\ncode line\n```\n\n| h1 | h2 |\n|----|----|\n| c1 | c2 |");
    expect(out).not.toMatch(/<(img|blockquote|pre|code|table)/);
    for (const word of ["a logo", "quoted", "code line", "h1", "c2"]) expect(out).toContain(word);
  });
});

describe("mailto", () => {
  it("drops header parameters", () => {
    const out = html("[a](mailto:x@example.org?bcc=evil@example.org&subject=hi)");
    expect(out).toContain('href="mailto:x@example.org"');
    expect(out).not.toContain("bcc");
  });
});

describe("robustness", () => {
  it("does not overflow on deeply nested input", () => {
    for (const src of ["- ".repeat(1500) + "x", "> ".repeat(2000) + "x", " ".repeat(2000) + "- x\n".repeat(2)]) {
      expect(() => html(src)).not.toThrow();
      expect(() => descriptionText(src)).not.toThrow();
    }
  });
  it("keeps list start numbers and single tildes", () => {
    expect(html("3. a\n4. b")).toContain('start="3"');
    expect(html("about ~5~ miles")).toContain("~5~");
  });
});

describe("descriptionText", () => {
  it("strips Markdown and stays within the limit at a word boundary", () => {
    const md = "## Heading\n\n" + "**Bold** words with [a link](https://example.org) and more text, ".repeat(10);
    const out = descriptionText(md);
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out).not.toMatch(/[*#[\]]/);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/\s…$/);
    expect(out.startsWith("Heading Bold words with a link and more text")).toBe(true);
  });

  it("returns short text unchanged apart from whitespace", () => {
    expect(descriptionText("Hello\n\n  there   *you*")).toBe("Hello there you");
    expect(descriptionText("")).toBe("");
  });

  it("shows HTML as text and never throws on odd input", () => {
    expect(descriptionText("<b>x</b> ![alt](u) [t](javascript:x)")).toBe("<b>x</b> alt t");
    expect(descriptionText("a".repeat(400), 50).length).toBeLessThanOrEqual(50);
  });
});
