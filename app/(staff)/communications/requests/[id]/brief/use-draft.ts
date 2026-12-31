"use client";

import { useEffect, useRef, useState } from "react";
import type { Brief } from "@/data/access/communications-brief";
import type { BriefValues, StoredDraft } from "@/data/communications/design";
import { draftBriefAction } from "../../actions";

/** Story 22.15: asking for an AI draft, from the brief's page. Nothing here saves. */

export const DRAFT_FAILED = "The draft didn’t work. Your brief is as it was.";
const DRAFT_LIMIT = "That’s enough drafting for now. Try again later.";
/** The design card sets this to the job, and the brief's page starts the draft there. */
export const START_KEY = "draft-brief";

type Props = {
  brief: Brief;
  values: BriefValues;
  setDescription: (words: string) => void;
  draft: StoredDraft | null;
  setDraft: (draft: StoredDraft) => void;
};

export function useDraft({ brief, values, setDescription, draft, setDraft }: Props) {
  const [drafting, setDrafting] = useState(false);
  const [failed, setFailed] = useState("");
  /** Why it asks first, or "" when it isn't asking. */
  const [asking, setAsking] = useState("");
  /** What the last draft on this page wrote; null when what is shown is what was stored. */
  const [drafted, setDrafted] = useState<string | null>(null);
  const jobId = brief.design.jobId;

  const run = async () => {
    setAsking("");
    setFailed("");
    setDrafting(true);
    const before = draft?.before ?? values.description;
    const result = await draftBriefAction(jobId, { questions: draft?.questions ?? [] }).catch(() => null);
    setDrafting(false);
    if (!result?.ok) return setFailed(result?.error.code === "rate_limited" ? DRAFT_LIMIT : DRAFT_FAILED);
    setDescription(result.data.description);
    setDraft({ before, questions: result.data.questions });
    setDrafted(result.data.description);
  };

  /** A brief someone changed is never replaced without asking. */
  const start = () => {
    if (drafting) return;
    if (values.description === drafted) return void run();
    if (values.description !== brief.values.description) return setAsking("You have changed this answer.");
    if (brief.work.touched.includes("description")) return setAsking("Someone has changed this answer.");
    void run();
  };

  const putBack = () => {
    if (draft?.before === undefined) return;
    setDescription(draft.before);
    setDraft({ questions: draft.questions });
    setDrafted(null);
  };

  const startNow = useRef(start);
  useEffect(() => {
    if (sessionStorage.getItem(START_KEY) !== jobId) return;
    sessionStorage.removeItem(START_KEY);
    if (brief.work.drafting === "ready") startNow.current();
  }, [jobId, brief.work.drafting]);

  return { drafting, failed, asking, fresh: drafted !== null, start, run, keep: () => setAsking(""), putBack };
}
