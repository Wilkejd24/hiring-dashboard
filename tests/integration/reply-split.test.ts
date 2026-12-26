import { describe, expect, it } from "vitest";
import { replyText } from "@/data/comms/inbound-parse";
import { splitReply } from "@/data/comms/reply-split";

/** A reply shows only what was newly written; the earlier email is folded, never lost. Made-up samples. */

const NEW = "Thursday works for me.\n\nSee you then,\nSam";
const ADDR = "Pat Doe <pat@example.org>";
const join = (...parts: string[]) => parts.join("\n");

describe("folds the earlier email", () => {
  const cases: [string, string][] = [
    ["Gmail", join(`On Tue, Dec 22, 2026 at 9:14 AM ${ADDR} wrote:`, "", "> Hi Sam,", ">", "> Does Thursday work?")],
    ["Gmail wrapped over two lines", join("On Tue, Dec 22, 2026 at 9:14 AM Pat Doe <", "pat@example.org> wrote:", "> Hi Sam")],
    ["wrapped over three lines", join("On Tuesday, December 22, 2026 at 9:14 AM,", "Pat Doe from the office", "<pat@example.org> wrote:", "> Hi Sam")],
    ["Apple Mail", join(`On Dec 22, 2026, at 9:14 AM, ${ADDR} wrote:`, "", "> Hi Sam")],
    ["Yahoo", join(`On Tuesday, December 22, 2026 at 09:14:00 AM CST, ${ADDR} wrote:`, "", "Hi Sam, does Thursday work?")],
    ["old Yahoo", join("--- On Tue, 12/22/26, Pat Doe <pat@example.org> wrote:", "Hi Sam")],
    ["Outlook original message", join("-----Original Message-----", "From: Pat Doe", "Hi Sam")],
    ["Outlook header block", join(`From: ${ADDR}`, "Sent: Tuesday, December 22, 2026 9:14 AM", "To: Sam", "Subject: Hello", "", "Hi Sam")],
    ["Outlook with the underscore line", join("________________________________", `From: ${ADDR}`, "Sent: Tuesday", "To: Sam", "Cc: Lee", "Subject: Hello", "Hi Sam")],
    ["bare quoted lines", join("> Hi Sam", "> Does Thursday work?")],
    ["a long quote that was cut off", join("> Hi Sam", "", "[Cut off here: the email was longer.]")],
  ];
  it.each(cases)("%s", (_name, earlier) => {
    expect(splitReply(`${NEW}\n\n${earlier}`)).toEqual({ reply: NEW, quoted: earlier });
  });

  it("an HTML-only email", () => {
    const html = `<div dir="ltr">Thursday works.</div><br><div class="gmail_quote"><div class="gmail_attr">On Tue, Dec 22, 2026 at 9:14 AM Pat Doe &lt;<a href="mailto:pat@example.org">pat@example.org</a>&gt; wrote:<br></div><blockquote><div>Does Thursday work?</div></blockquote></div>`;
    const split = splitReply(replyText("", html));
    expect(split.reply).toBe("Thursday works.");
    expect(split.quoted).toContain("Does Thursday work?");
    const outlook = `<p>Yes.</p><hr><div><b>From:</b> Pat<br><b>Sent:</b> Tuesday<br><b>To:</b> Sam<br><b>Subject:</b> Hello</div><p>Hi Sam</p>`;
    expect(splitReply(replyText("", outlook)).reply).toBe("Yes.");
  });

  it("the phone's own line, with or without a quote", () => {
    expect(splitReply("Yes.\n\nSent from my iPhone")).toEqual({ reply: "Yes.", quoted: "Sent from my iPhone" });
    const earlier = `Sent from my iPhone\n\nOn Dec 22, 2026, at 9:14 AM, ${ADDR} wrote:\n> Hi`;
    expect(splitReply(`Yes.\n\n${earlier}`)).toEqual({ reply: "Yes.", quoted: earlier });
  });
});

describe("shows what the candidate wrote", () => {
  it("answers between and below quoted lines, folding only the quote at the end", () => {
    const answers = join(`On Dec 22, 2026, at 9:14 AM, ${ADDR} wrote:`, "> When can you start?", "In March.", "> Any questions?", "None yet.");
    expect(splitReply(answers)).toEqual({ reply: answers, quoted: "" });
    expect(splitReply(`${answers}\n\n> Thanks,\n> Pat`)).toEqual({ reply: answers, quoted: "> Thanks,\n> Pat" });
  });

  it.each([
    "On Monday I wrote to the office about this.",
    "On page 2 of my resume I list what my supervisor wrote:\nThey called me steady.",
    "On reflection, here is what I wrote:\nI would love to.",
    "From: my experience, this is a good fit.",
    "From: my experience\nTo: yours, there is a lot in common.",
    "Sent from my heart. I mean it.\nThank you.",
    "---------- Forwarded message ---------\nFrom: Lee\nDate: Monday\nSubject: Reference\nTo: Sam\n\nSam is great.",
  ])("an ordinary sentence: %s", (text) => {
    expect(splitReply(text)).toEqual({ reply: text, quoted: "" });
  });

  it("the whole text when nothing else would be left", () => {
    for (const text of ["> Hi Sam", "Sent from my iPhone", `On Dec 22, 2026, at 9:14 AM, ${ADDR} wrote:\n> Hi`, "-----Original Message-----\nHi"]) {
      expect(splitReply(text)).toEqual({ reply: text, quoted: "" });
    }
  });

  it("stays quick on long hostile text", () => {
    const hostile = [
      "-".repeat(20_000),
      `On ${"1".repeat(20_000)} wrote`,
      "On 1:00 @\n".repeat(2_000),
      "From: a\n".repeat(2_500),
      "\n".repeat(20_000),
      `> ${"x\n> ".repeat(5_000)}y\nz`,
      `On 1 wrote:\n${"\n".repeat(20_000)}`,
      `Sent from my ${" ".repeat(20_000)}!`,
    ];
    const started = performance.now();
    for (const text of hostile) splitReply(text);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
