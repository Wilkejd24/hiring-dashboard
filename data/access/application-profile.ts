// Reads one application for its profile.

import { keepInMindOfTx } from "@/data/hiring/keep-in-mind";
import { markFirstOpenedTx } from "@/data/hiring/candidates";
import { getApplicationTx, type ApplicationDetail } from "@/data/hiring/application-detail";
import { listFeedbackTx, type FeedbackItem } from "@/data/hiring/committee-feedback";
import { listVotesTx, type ApplicationVotes } from "@/data/hiring/committee-votes";
import { listHistoryTx, type HistoryItem } from "@/data/hiring/history-list";
import { listNotesTx, type NoteItem } from "@/data/hiring/notes";
import { unseenMentionsTx } from "@/data/hiring/mentions";
import type { FormAnswer } from "@/data/hiring/schema";
import { formAnswersTx } from "@/data/hiring/form-answers";
import { stepsOfApplicationTx, type StepView } from "@/data/hiring/step-views";
import { resultsOfApplicationTx, type ResultView } from "@/data/hiring/assessment-results";
import { activeLinkLabelsTx } from "@/data/hiring/share-link-list";
import { getWriteupTx, type WriteupView } from "@/data/hiring/writeups";
import { holdsCoveringApplicationTx, type ActiveHold } from "@/data/hiring/legal-holds";
import { applicationRetentionRowsTx, retentionState, type RetentionState } from "@/data/hiring/retention";
import { archiveStateTx, type ArchiveState } from "@/data/hiring/archive";
import { can } from "@/data/identity/permissions";
import { withAccess, type Actor, type Tx } from "./index";
import { canSee, roleScopeTx, seesAllApplications, staffWhoSeeRoleTx } from "./role-limit";

/**
 * The profile: the application with its writeup, committee feedback and votes
 * (E03-REQ-06, 38, 48), notes and history (E02-UX-31), its candidate steps and the
 * form answers it came with (E04-REQ-24, 36), and its assessment results, live and superseded (story 4.4).
 */
export type ApplicationProfile = ApplicationDetail & {
  writeup: WriteupView | null;
  committeeFeedback: FeedbackItem[];
  votes: ApplicationVotes;
  notes: NoteItem[];
  /** Epic 16 story 7: the staff "@" may name here, without the viewer. */
  mentionable: { userId: string; name: string }[];
  /** The viewer has a mention on this candidate they had not opened. */
  unseenMention: boolean;
  history: HistoryItem[];
  steps: StepView[];
  formAnswers: FormAnswer[] | null;
  assessments: ResultView[];
  /** E03-REQ-25: labels of the Active share links that include this application. */
  shareLinkLabels: string[];
  /**
   * Story 6.6 (E06-REQ-06, 08): the purge date state and the active holds
   * covering this application. Hold reasons only for `record.manage`.
   */
  records: { retention: RetentionState; holds: ActiveHold[] };
  /** Story 6.11 (E06-REQ-30): when and by whom the person was archived; null while not archived. */
  archived: ArchiveState;
  /** Story 9.1 (E09-REQ-02): true when this view was the application's first open by staff. */
  firstOpen: boolean;
  /** Story 16.8: the person's keep-in-mind mark; null when not on the list or the viewer doesn't manage candidates. */
  keptInMind: { note: string | null } | null;
  /** Epic 16 story 2: the viewer is not on this limited role; they see it only because they are invited to interview. */
  invitedOnly: boolean;
};

/**
 * One application for its profile with its writeup, committee feedback,
 * votes, notes and history (E02-REQ-22, 32, E03-REQ-06, 38, 48),
 * or null when unknown or, given `roleId`, not in that role (no event then,
 * INV-9). One event `application.viewed` covers the whole read.
 */
export async function getApplication(
  actor: Actor | null,
  applicationId: string,
  roleId?: string,
): Promise<ApplicationProfile | null> {
  return withAccess<ApplicationProfile | null>(
    actor,
    {
      permission: "candidate.view",
      action: "application.viewed",
      record: { type: "application", id: applicationId },
      details: (a) => ({
        roleId: a.role.id,
        personId: a.person.id,
        otherApplicationCount: a.otherApplications.length,
        hasWriteup: a.writeup !== null,
        feedbackCount: a.committeeFeedback.length,
        voteCount: a.votes.entries.length,
        noteCount: a.notes.length,
        historyCount: a.history.length,
        stepCount: a.steps.filter((v) => !v.later || v.candidateStepId).length,
        assessmentCount: a.assessments.filter((r) => r.supersededAt === null).length,
        activeShareLinkCount: a.shareLinkLabels.length,
        onHold: a.records.holds.length > 0,
        archived: a.archived !== null,
        firstOpen: a.firstOpen,
      }),
    },
    async (tx, viewer, read) => {
      const app = await getApplicationTx(tx, applicationId, roleId);
      if (!app) return null;
      // Only this staff view counts as opening; share-link and applicant pages never come through here (E09-REQ-04).
      const firstOpen = await markFirstOpenedTx(tx, app.id, viewer.userId);
      const scope = await roleScopeTx(tx, viewer);
      const keeps = can(viewer, "candidate.manage") && !scope.hiddenRoleIds.has(app.role.id);
      const [writeup, committeeFeedback, votes, notes, mentionable, unseen, history, steps, formAnswers, assessments, shareLinkLabels, records, archived, keptInMind] = await read(
        (on) => getWriteupTx(on, app.id),
        (on) => listFeedbackTx(on, app.id),
        (on) => listVotesTx(on, app.id),
        (on) => listNotesTx(on, app.id),
        (on) => staffWhoSeeRoleTx(on, app.role.id),
        (on) => unseenMentionsTx(on, viewer.userId),
        (on) => listHistoryTx(on, app.id),
        (on) => stepsOfApplicationTx(on, app.id),
        (on) => formAnswersTx(on, app.id),
        (on) => resultsOfApplicationTx(on, app.id),
        (on) => activeLinkLabelsTx(on, app.id),
        (on) => applicationRecordsTx(on, app, can(viewer, "record.manage")),
        (on) => archiveStateTx(on, app.person.id),
        async (on) => {
          const kept = keeps ? await keepInMindOfTx(on, app.person.id) : null;
          // The note is shared by all the person's applications, so it shows only to someone who sees them all.
          return kept?.note && !(await seesAllApplications(on, viewer, app.person.id)) ? { note: null } : kept;
        },
      );
      return {
        ...app,
        // Epic 16 story 2: another application in a hidden role is not mentioned.
        otherApplications: app.otherApplications.filter((o) => canSee(scope, o.roleId, o.id)),
        invitedOnly: scope.hiddenRoleIds.has(app.role.id),
        firstOpen,
        writeup,
        committeeFeedback,
        votes,
        notes,
        // Epic 16 story 7: who "@" offers (never oneself), and whether a mention here is still unopened.
        mentionable: mentionable.filter((p) => p.userId !== viewer.userId),
        unseenMention: unseen.some((m) => m.applicationId === app.id),
        history,
        steps,
        formAnswers,
        assessments,
        shareLinkLabels,
        records,
        archived,
        keptInMind,
      };
    },
  );
}

async function applicationRecordsTx(
  tx: Tx,
  app: { id: string; role: { id: string }; person: { id: string } },
  showReasons: boolean,
): Promise<ApplicationProfile["records"]> {
  const [row] = await applicationRetentionRowsTx(tx, [app.id]);
  return {
    retention: row ? retentionState(row) : { kind: "no_decision" },
    holds: await holdsCoveringApplicationTx(tx, { personId: app.person.id, roleId: app.role.id }, showReasons),
  };
}
