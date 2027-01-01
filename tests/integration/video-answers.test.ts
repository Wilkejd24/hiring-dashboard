// The rules for a form question that asks for video links: what is kept and what is refused.

import { describe, expect, it } from "vitest";
import { checkAnswers } from "@/data/hiring/answers";
import { videoField } from "@/data/hiring/answer-fields";
import type { FormQuestion } from "@/data/hiring/setup-definition";
import { checkVideos, tooManyVideos, VIDEO_NOTE_TOO_LONG, VIDEOS_REQUIRED } from "@/data/hiring/video-answers";
import { videoRows } from "./video-setup";

const question: FormQuestion = { id: "0198c000-0000-7000-8000-000000000001", label: "Videos of you teaching", help: "", required: true, kind: "videos", maxVideos: 5 };
const url = (row: number) => videoField(question.id, row, "url");
const note = (row: number) => videoField(question.id, row, "note");
const link = (n: number) => `https://example.org/watch/${n}`;

describe("video link answers", () => {
  it("keeps the links with their notes, in row order, and lists them as text too", () => {
    const checked = checkAnswers([question], videoRows(question, [[` ${link(1)} `, "Sunday sermon,\nMarch 2026"], [link(2)]]));
    expect(checked).toMatchObject({
      ok: true,
      answers: [
        {
          answer: `Sunday sermon, March 2026: ${link(1)}\n${link(2)}`,
          videos: [{ url: link(1), note: "Sunday sermon,\nMarch 2026" }, { url: link(2), note: "" }],
        },
      ],
    });
  });

  it("ignores empty rows and keeps the same link once, with whichever note it has", () => {
    const { videos, fields } = checkVideos(question, videoRows(question, [["", ""], [link(1)], ["HTTPS://EXAMPLE.ORG/watch/1", "Again"]]));
    expect(fields).toEqual({});
    expect(videos).toEqual([{ url: link(1), note: "Again" }]);
  });

  it("puts each mistake on its own row", () => {
    const { fields } = checkVideos(
      question,
      videoRows(question, [[link(1)], ["http://example.org/v"], ["javascript:alert(1)"], ["", "A note on its own"], [link(2), "n".repeat(201)]]),
    );
    expect(fields).toEqual({
      [url(1)]: "Use a link that starts with https://.",
      [url(2)]: "Use a link that starts with https://.",
      [url(3)]: "Paste the link to your video.",
      [note(4)]: VIDEO_NOTE_TOO_LONG,
    });
    expect(checkVideos(question, videoRows(question, [["https://sam:secret@example.org/v"], ["https://example.org/a b"]])).fields).toEqual({
      [url(0)]: "Use the video's share link, without a user name or password in it.",
      [url(1)]: "A link has no spaces in it.",
    });
  });

  it("refuses more than the most allowed, on the first row past it", () => {
    const six = videoRows(question, [1, 2, 3, 4, 5, 6].map((n) => [link(n)]));
    expect(checkVideos(question, six).fields).toEqual({ [url(5)]: tooManyVideos(5) });
    // Without a number, the most is 3.
    expect(checkVideos({ ...question, maxVideos: undefined }, six).fields).toMatchObject({ [url(3)]: tooManyVideos(3) });
  });

  it("asks for at least one when required, on the first row", () => {
    expect(checkVideos(question, videoRows(question, [["", ""]])).fields).toEqual({ [url(0)]: VIDEOS_REQUIRED });
    expect(checkVideos(question, {}).fields).toEqual({ [url(0)]: VIDEOS_REQUIRED });
    expect(checkVideos(question, { [url(2)]: "", [note(2)]: "" }).fields).toEqual({ [url(2)]: VIDEOS_REQUIRED });
    expect(checkVideos({ ...question, required: false }, {})).toEqual({ videos: [], fields: {} });
  });

  it("leaves a words question as it was", () => {
    const words: FormQuestion = { id: question.id, label: "Why?", help: "", required: false };
    expect(checkAnswers([words], { [`q_${words.id}`]: " Because " })).toStrictEqual({ ok: true, answers: [{ ...words, answer: "Because" }] });
  });
});
