import { describe, expect, it } from "vitest";
import { htmlToText } from "@/data/core/html-text";
import { indeedPage } from "../fixtures/drive-folder";

describe("htmlToText (AD-23, E02-REQ-67)", () => {
  it("keeps only the visible text of an Indeed page: no script, style, head, comments or markup", () => {
    const text = htmlToText(indeedPage("Marina Hartwell"));
    expect(text).toBe(["Marina Hartwell", "", "Applied for Worship Director & Music", "", "Led worship for 6 years", "Fluent in Spanish"].join("\n"));
    expect(text).not.toMatch(/dataLayer|font-family|Indeed application|internal note|Enable JavaScript|</);
  });

  it("drops script, style, head, noscript and template with their content, in any case", () => {
    const html = `<HTML><HEAD><TITLE>t</TITLE></HEAD><body>a<SCRIPT type="x">alert(1)</SCRIPT>b<Style>p{}</Style>c<noscript>n</noscript>d<template><p>t</p></template>e</body></HTML>`;
    expect(htmlToText(html)).toBe("abcde");
  });

  it("reads a page with tags left open in bounded time", () => {
    for (const piece of ["<a", "<!", "<?", "<script ", "<head>", "<head></head "]) {
      const started = performance.now();
      htmlToText(piece.repeat(Math.ceil(100_000 / piece.length)));
      expect(performance.now() - started, piece).toBeLessThan(500);
    }
  });

  it("keeps text after the last tag", () => {
    expect(htmlToText("<p>Budget</p>under < 5 &amp; <b")).toBe("Budget\nunder < 5 & <b");
  });

  it("an unclosed script drops everything after it; comments go, even unclosed", () => {
    expect(htmlToText("<p>Shown</p><script>var a = '<p>hidden</p>'")).toBe("Shown");
    expect(htmlToText("<p>One</p><!-- gone --><p>Two</p><!-- unclosed")).toBe("One\n\nTwo");
  });

  it("block tags start lines (closing p, div, h end them); inline tags do not; at most one blank line between lines", () => {
    expect(htmlToText("<div>A <b>bold</b> <span>word</span></div><br><br><br><br><p>B</p><li>C</li><li>D</li><tr><td>E</td><td>F</td></tr><h3>G</h3>")).toBe(
      "A bold word\n\nB\n\nC\nD\nE F\nG",
    );
  });

  it("collapses spaces and source line breaks within a line", () => {
    expect(htmlToText("<p>  Lots   of\n   space\t here  </p>")).toBe("Lots of space here");
  });

  it("decodes named and numeric entities, and keeps unknown ones", () => {
    expect(htmlToText("<p>Tom &amp; Jerry &lt;3 &quot;hi&quot; &#39;x&#39; &#x2014; caf&eacute; &nbsp;a&hellip; &bogus; &constructor;</p>")).toBe(
      "Tom & Jerry <3 \"hi\" 'x' — café a… &bogus; &constructor;",
    );
    expect(htmlToText("&#0; &#xD800; &#1114112;")).toBe("� � �");
  });

  it("decodes bytes as UTF-8, invalid bytes as U+FFFD", () => {
    expect(htmlToText(new Uint8Array([0x3c, 0x70, 0x3e, 0x63, 0x61, 0x66, 0xc3, 0xa9, 0xff, 0x3c, 0x2f, 0x70, 0x3e]))).toBe("café�");
  });

  it("an unclosed head ends at <body>; with no body, its content is kept", () => {
    expect(htmlToText("<html><head><title>Indeed</title><meta charset='utf-8'><body><p>Sam Rivera</p></body></html>")).toBe("Sam Rivera");
    expect(htmlToText("<head><p>Only text</p>")).toBe("Only text");
  });

  it("table cells are separated by a space", () => {
    expect(htmlToText("<table><tr><td>Phone</td><td>555-0101</td></tr><tr><th>Email</th><th>a@b.org</th></tr></table>")).toBe("Phone 555-0101\nEmail a@b.org");
  });

  it("a page with only markup has no visible text", () => {
    expect(htmlToText("<html><head><script>x()</script></head><body><div><img src='a.png'><br></div></body></html>")).toBe("");
  });
});
