import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { describe as historyText } from "@/app/(staff)/roles/[roleId]/applications/[applicationId]/history-card";
import type { HistoryItem } from "@/data/access/candidates";

const said = (item: Partial<HistoryItem>) =>
  renderToStaticMarkup(createElement(Fragment, null, historyText(item as HistoryItem, "Sam")))
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "");

describe("Epic 3 history wording (retrospective F-R6; the writeup kinds are covered end to end)", () => {
  it("sharing and feedback", () => {
    expect(said({ kind: "shared" })).toBe("shared Sam on a link");
    expect(said({ kind: "unshared" })).toBe("removed Sam from a link");
    expect(said({ kind: "committee_feedback_added" })).toBe("added committee feedback");
    expect(said({ kind: "committee_feedback_added", from: "edited" })).toBe("edited committee feedback");
  });

  it("votes and corrections", () => {
    expect(said({ kind: "vote_recorded", voteBody: "committee", to: "Recommended" })).toBe("recorded the committee vote: Recommended");
    expect(said({ kind: "vote_recorded", voteBody: "consistory", to: "Approved", voteAfterHire: true })).toBe(
      "recorded the consistory vote: Approved (entered after the hire)",
    );
    expect(said({ kind: "vote_corrected", voteBody: "consistory", from: "Approved", to: "Declined" })).toBe("corrected the consistory vote: Declined (was Approved)");
  });
});
