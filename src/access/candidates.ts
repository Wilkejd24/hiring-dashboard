import * as z from "zod";
import { fieldErrors, isUniqueViolation, NotPermittedError } from "@/src/core/errors";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { keepInMindOfTx } from "@/src/hiring/keep-in-mind";
import {
  addCandidateTx,
  findSamePersonTx,
  type AddedCandidate,
  type SamePerson,
} from "@/src/hiring/candidate-add";
import {
  applicationIdSchema,
  candidateSchema,
  markFirstOpenedTx,
  updateApplicantTx,
} from "@/src/hiring/candidates";
import { getApplicationTx, type ApplicationDetail, type OtherApplication } from "@/src/hiring/application-detail";
import { listFeedbackTx, type FeedbackItem } from "@/src/hiring/committee-feedback"; import { listVotesTx, type ApplicationVotes } from "@/src/hiring/committee-votes";
import { listHistoryTx, type HistoryItem } from "@/src/hiring/history-list";
import { listNotesTx, type NoteItem } from "@/src/hiring/notes";
import { unseenMentionsTx } from "@/src/hiring/mentions";
import { roleIdSchema } from "@/src/hiring/roles";
import type { FormAnswer } from "@/src/hiring/schema";
import { formAnswersTx } from "@/src/hiring/form-answers"; import { stepsOfApplicationTx, type StepView } from "@/src/hiring/step-views";
import { resultsOfApplicationTx, type ResultView } from "@/src/hiring/assessment-results";
import { activeLinkLabelsTx } from "@/src/hiring/share-link-list";
import { getWriteupTx, type WriteupView } from "@/src/hiring/writeups";
import { holdsCoveringApplicationTx, type ActiveHold } from "@/src/hiring/legal-holds";
import { applicationRetentionRowsTx, retentionState, type RetentionState } from "@/src/hiring/retention";
import {
  archivePersonTx,
  archiveStateTx,
  deletePersonTx,
  unarchivePersonTx,
  type ArchiveChange,
  type ArchiveState,
  type PersonDeleted,
} from "@/src/hiring/archive";
import { storageDeletedTx, storageDeleteFailedTx } from "@/src/hiring/storage-deletions";
import { errorFields } from "@/src/core/log";
import { getDb } from "@/src/platform/db";
import { getFileStore } from "@/src/platform/files";
import { can } from "@/src/identity/permissions";
import { withAccess, type Actor, type Tx } from "./index";
import { canSee, isEmailHidden, isRecordAllowed, LIMITED_RULE, roleScopeTx, seesAllApplications, staffWhoSeeRoleTx } from "./role-limit";
import { deleteGoogleEventsAfterCommit } from "./interviews";
import { hiringResult, permissionFirst, ROLE_NOT_FOUND } from "./roles";

/**
 * Applicants and applications through the data access layer (E02-REQ-10..15,
 * 40, 47, 51, 52, AD-4). Changes need `candidate.manage`; reads need
 * `candidate.view`. Audit details hold only ids, enum values and counts (AD-15).
 */

export type { ArchiveState };
export type { ApplicationDetail, ApplicationVotes, FeedbackItem, FormAnswer, HistoryItem, NoteItem, OtherApplication, ResultView, StepView, WriteupView };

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

export const APPLICATION_NOT_FOUND = "This candidate isn't available.";

/** Epic 16 story 2: both name nobody and no role. */
const ADMIN_ADDS = "Only an admin can add this email address here.";
const ADMIN_EDITS = "Only an admin can change this applicant's name, email or phone.";

export type AddCandidateOutcome =
  | { status: "created"; applicationId: string; roleId: string }
  /** E02-UX-76: nothing saved yet; the dialog shows the notice and asks again. */
  | { status: "same_person"; personName: string; otherRoles: string[] }
  /** E02-REQ-40: nothing saved; open the existing application. */
  | { status: "duplicate"; applicationId: string; roleId: string };

const addCandidateSchema = candidateSchema.extend({ confirmSamePerson: z.boolean().default(false) });

const invalid = <T>(error: z.ZodError) => fail<T>("invalid_input", "Check the highlighted fields.", fieldErrors(error));

/**
 * E02-REQ-10..13, 40, 47: adds a candidate by hand. With an email address that
 * matches an applicant and no `confirmSamePerson`, saves nothing and returns
 * `same_person` (event `applicant.viewed` on that person). Event
 * `application.created` on the new application.
 */
export async function addCandidate(
  actor: Actor | null,
  roleId: string,
  input: unknown,
  retried = false,
): Promise<ActionResult<AddCandidateOutcome>> {
  const refused = await permissionFirst<AddCandidateOutcome>(actor, "candidate.manage", "application.created", { type: "application" });
  if (refused) return refused;
  const parsed = addCandidateSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  // Epic 16 story 2: a limited role takes candidates only from its team, checked before anything about them is read.
  const limited = await permissionFirst<AddCandidateOutcome>(actor, "candidate.manage", "application.created", { type: "role", id: roleId });
  if (limited) return limited;
  const { confirmSamePerson, ...candidate } = parsed.data;

  try {
    if (candidate.email && !confirmSamePerson) {
      const match = await withAccess<SamePerson | null>(
        actor,
        {
          permission: "candidate.manage",
          action: "applicant.viewed",
          record: { type: "person", id: (m) => m.person.id },
          details: (m) => ({
            roleId,
            ...(m.existingApplicationId ? { applicationId: m.existingApplicationId } : {}),
            otherApplicationCount: m.otherRoles.length,
          }),
        },
        async (tx, a) => {
          // Epic 16 story 2: an applicant the user can't see is never shown; the add below refuses.
          if (await isEmailHidden(tx, a, candidate.email!)) return null;
          const found = await findSamePersonTx(tx, roleId, candidate.email!);
          if (!found) return null;
          // Applications in hidden roles are not mentioned.
          const scope = await roleScopeTx(tx, a);
          return { ...found, otherRoles: found.otherRoles.filter((r) => canSee(scope, r.roleId)) };
        },
      );
      if (match?.existingApplicationId) return ok({ status: "duplicate", applicationId: match.existingApplicationId, roleId });
      if (match) return ok({ status: "same_person", personName: match.person.name, otherRoles: match.otherRoles.map((r) => r.title) });
    }

    const added = await withAccess<AddedCandidate | null>(
      actor,
      {
        permission: "candidate.manage",
        action: "application.created",
        record: { type: "application", id: (a) => a.applicationId },
        details: (a) => ({
          roleId: a.roleId,
          personId: a.personId,
          setupVersionId: a.setupVersionId,
          stageId: a.stageId,
          origin: a.origin,
          samePerson: a.samePerson,
        }),
      },
      async (tx, a) => {
        // Linking would show the applicant's name, email and phone to someone outside the hiring team.
        if (candidate.email && (await isEmailHidden(tx, a, candidate.email))) throw new NotPermittedError(LIMITED_RULE, ADMIN_ADDS);
        return addCandidateTx(tx, roleId, candidate, { origin: "added", actorUserId: a.userId, allowSamePerson: confirmSamePerson });
      },
    );
    if (!added) return fail("not_found", ROLE_NOT_FOUND);
    return ok({ status: "created", applicationId: added.applicationId, roleId });
  } catch (error) {
    // Two adds of one email at once: the loser asks again and now finds the person.
    if (isUniqueViolation(error) && !retried) return addCandidate(actor, roleId, { ...candidate, confirmSamePerson: false }, true);
    const result = hiringResult<AddCandidateOutcome>(error);
    if (!result.ok && result.error.code === "duplicate_application" && result.error.details?.applicationId) {
      return ok({ status: "duplicate", applicationId: result.error.details.applicationId, roleId });
    }
    return result;
  }
}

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

export type ApplicantUpdated = { applicationId: string; personId: string; changed: boolean };

/**
 * E02-REQ-51, 52: edits the applicant's name, email address, phone, and this
 * application's source. An email address of another applicant is refused,
 * naming them. Event `applicant.updated` on the person with the changed field
 * names; saving the same values records nothing.
 */
export async function updateApplicant(
  actor: Actor | null,
  applicationId: string,
  input: unknown,
  retried = false,
): Promise<ActionResult<ApplicantUpdated>> {
  const refused = await permissionFirst<ApplicantUpdated>(actor, "candidate.manage", "applicant.updated", {
    type: "application",
    id: applicationId,
  });
  if (refused) return refused;
  const parsed = candidateSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);

  try {
    let unchanged: ApplicantUpdated | null = null;
    const result = await withAccess<{ applicationId: string; personId: string; fields: string[] } | null>(
      actor,
      {
        permission: "candidate.manage",
        action: "applicant.updated",
        record: { type: "person", id: (r) => r.personId },
        details: (r) => ({ applicationId: r.applicationId, fields: r.fields }),
      },
      async (tx, a) => {
        const change = await updateApplicantTx(tx, applicationId, parsed.data);
        if (!change) return null;
        // Epic 16 story 2: these are shared with applications the user may not see (the change rolls back).
        if (change.changed && change.fields.some((f) => f !== "source") && !(await seesAllApplications(tx, a, change.personId))) {
          throw new NotPermittedError(LIMITED_RULE, ADMIN_EDITS);
        }
        if (!change.changed) {
          unchanged = { applicationId: change.applicationId, personId: change.personId, changed: false };
          return null;
        }
        return { applicationId: change.applicationId, personId: change.personId, fields: change.fields };
      },
    );
    if (result) return ok({ applicationId: result.applicationId, personId: result.personId, changed: true });
    return unchanged ? ok(unchanged) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    // Another edit took the address at the same moment: ask again for the named refusal.
    if (isUniqueViolation(error) && !retried) return updateApplicant(actor, applicationId, input, true);
    const result = hiringResult<ApplicantUpdated>(error);
    // Epic 16 story 2: the other applicant is named only to someone who may see them.
    const otherId = !result.ok && result.error.code === "email_taken" ? result.error.details?.personId : undefined;
    if (otherId && actor?.kind === "user") {
      const visible = await isRecordAllowed(getDb(), actor, { permission: "candidate.view", action: "applicant.updated", record: { type: "person", id: otherId } });
      if (!visible) {
        const message = "This email address belongs to another applicant.";
        return fail("email_taken", message, { email: message });
      }
    }
    return result;
  }
}

export type CandidateArchived = { personId: string; applicationCount: number };

/**
 * Story 6.11 (E06-REQ-28, 31, 33): archives or unarchives the candidate an
 * application belongs to: the person and all their applications. Needs
 * `candidate.archive` (hiring manager, admin); a refusal is recorded. Event
 * `candidate.archived` / `candidate.unarchived` on the person with the
 * application's id and the count of the person's applications only.
 */
async function changeArchive(
  actor: Actor | null,
  applicationId: string,
  action: "candidate.archived" | "candidate.unarchived",
): Promise<ActionResult<CandidateArchived>> {
  const refused = await permissionFirst<CandidateArchived>(actor, "candidate.archive", action, { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    const change = await withAccess<ArchiveChange | null>(
      actor,
      {
        permission: "candidate.archive",
        action,
        record: { type: "person", id: (c) => c.personId },
        details: (c) => ({ applicationId: c.applicationId, applicationCount: c.applicationIds.length }),
      },
      (tx, a) => (action === "candidate.archived" ? archivePersonTx : unarchivePersonTx)(tx, applicationId, a.userId),
    );
    return change ? ok({ personId: change.personId, applicationCount: change.applicationIds.length }) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/** E06-REQ-28: hides the candidate and all their applications from every list until unarchived. */
export function archiveCandidate(actor: Actor | null, applicationId: string): Promise<ActionResult<CandidateArchived>> {
  return changeArchive(actor, applicationId, "candidate.archived");
}

/** E06-REQ-31: shows the candidate everywhere again. */
export function unarchiveCandidate(actor: Actor | null, applicationId: string): Promise<ActionResult<CandidateArchived>> {
  return changeArchive(actor, applicationId, "candidate.unarchived");
}

export type CandidateDeleted = { applicationCount: number; filesDeleted: number; filesPending: number };

const deleteSchema = z.object({ confirmName: z.string().max(500).default("") });

/**
 * Deletes queued stored files right after the delete committed; a failure
 * stays in `storage_deletion` for the daily purge to retry (E06-REQ-15a).
 * Logs the error's kind and code only.
 */
export async function deleteStoredFilesNow(keys: string[]): Promise<number> {
  let deleted = 0;
  for (const key of keys) {
    try {
      await getFileStore().delete(key);
      await getDb().transaction((tx) => storageDeletedTx(tx, key));
      deleted += 1;
    } catch (error) {
      const fields = errorFields(error);
      console.error("candidate.file_delete_failed", fields);
      try {
        await getDb().transaction((tx) => storageDeleteFailedTx(tx, key, fields.code ?? fields.error));
      } catch (inner) {
        console.error("candidate.file_delete_failed", errorFields(inner));
      }
    }
  }
  return deleted;
}

/**
 * Story 6.11 part 2 (E06-REQ-34..37): deletes the candidate an application
 * belongs to permanently: the person, every application with everything
 * stored for it, their documents and stored files. Needs `candidate.delete`
 * (admin only); others are refused and the refusal recorded. `confirmName`
 * must be the person's name. Refused (and recorded, rule `legal_hold`) while
 * a legal hold covers the person or any of their roles. One
 * `candidate.deleted` event on the person with counts per table only, never
 * the name or email; earlier events stay. Stored files are deleted right
 * after the commit; any that fail stay queued for the daily purge.
 */
export async function deleteCandidate(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<CandidateDeleted>> {
  const refused = await permissionFirst<CandidateDeleted>(actor, "candidate.delete", "candidate.deleted", { type: "application", id: applicationId });
  if (refused) return refused;
  const parsed = deleteSchema.safeParse(input ?? {});
  if (!parsed.success) return invalid(parsed.error);
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    const deleted = await withAccess<PersonDeleted | null>(
      actor,
      {
        permission: "candidate.delete",
        action: "candidate.deleted",
        record: { type: "person", id: (d) => d.personId },
        details: (d) => ({ applicationCount: d.applicationCount, rows: d.rows, filesQueued: d.filesQueued }),
      },
      (tx) => deletePersonTx(tx, applicationId, parsed.data.confirmName),
    );
    if (!deleted) return fail("not_found", APPLICATION_NOT_FOUND);
    const filesDeleted = await deleteStoredFilesNow(deleted.storageKeys);
    // Epic 14 (E14-REQ-19): interviews still to come are taken off the connected calendar after the commit; a failure is logged only.
    await deleteGoogleEventsAfterCommit(deleted.googleEventIds);
    return ok({ applicationCount: deleted.applicationCount, filesDeleted, filesPending: deleted.storageKeys.length - filesDeleted });
  } catch (error) {
    return hiringResult(error);
  }
}
