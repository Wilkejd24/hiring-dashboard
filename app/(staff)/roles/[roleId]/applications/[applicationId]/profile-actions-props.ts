// What the profile page hands the actions and dialogs in its header.

import type { ReactNode } from "react";
import type { TemplateOption } from "@/data/access/messages";
import type { Mentionable } from "@/data/hiring/mention-text";
import type { Stage } from "@/data/hiring/setup-definition";
import type { Candidate } from "@/components/candidate/move-wording";

export type ProfileActionsProps = {
  applicationId: string;
  roleId: string;
  personId: string;
  name: string;
  candidate: Candidate;
  applicationCount: number;
  /** What this user may do on this application (archived applications hide every write). */
  can: {
    move: boolean;
    reopen: boolean;
    message: boolean;
    note: boolean;
    edit: boolean;
    records: boolean;
    links: boolean;
    archive: boolean;
    delete: boolean;
    /** Story 8.1 (E08-REQ-07): change a Hired application's start date. */
    startDate: boolean;
    /** Epic 14 (E14-REQ-10): Schedule interview, for an open, unarchived application. */
    interview: boolean;
    /** Story 16.8: Add to another role, and Keep in mind. */
    reuse: boolean;
  };
  /** Story 16.8: the person's keep-in-mind mark, or null. */
  kept: { note: string | null } | null;
  /** Who "@" offers in the note dialog. */
  mentionable: Mentionable[];
  /** Story 8.1: a Hired application's start date (`YYYY-MM-DD`), or null (a hire from before start dates were asked for). */
  startDate: string | null;
  email: string | null;
  templates: TemplateOption[];
  /** A Sent decision message or a logged decision already tells the candidate (no prompt after a decline). */
  told: boolean;
  /** Declined and chosen to be sent nothing: no prompt, and a decision message from here is sent after all. */
  noMessage: boolean;
  stages: Stage[];
  currentStageId: string;
  details: { applicationId: string; name: string; email: string; phone: string; source: string };
  /** The "Setup version N · added <date>" line, kept in the More menu. */
  addedLine: string;
  recordsPanel: ReactNode | null;
  linksPanel: ReactNode | null;
  otherPanel: ReactNode | null;
  /** E07-REQ-17: the dialog the address asks to open on load (already checked against permissions on the server). */
  initialOpen: "message" | "note" | "move" | "edit" | null;
};
