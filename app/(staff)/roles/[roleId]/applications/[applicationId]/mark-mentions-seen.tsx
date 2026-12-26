"use client";

import { useEffect } from "react";
import { menuCountsChanged } from "@/components/menu/menu-counts";
import { markMentionsSeenAction } from "../../../note-actions";

/** Epic 16 story 7: this page is open, so the user's mentions on it are done. A POST after load, never the link's GET. */
export function MarkMentionsSeen({ applicationId }: { applicationId: string }) {
  useEffect(() => {
    markMentionsSeenAction(applicationId).then(menuCountsChanged).catch(() => {});
  }, [applicationId]);
  return null;
}
