import { sql } from "drizzle-orm";
import { recordAuditEvent } from "@/data/core/audit";
import { isUniqueViolation } from "@/data/core/errors";
import { errorFields } from "@/data/core/log";
import { isHiringInputError } from "@/data/hiring/errors";
import {
  applyKeys,
  countRateTx,
  recordAttemptTx,
  type RateCheck,
} from "@/data/hiring/intake-rate-limits";
import {
  elapsedBucket,
  INTAKE_CONFIRMATION,
  INTAKE_FIELDS,
  submitApplicationTx,
  type StoredIntakeFile,
  type SubmittedApplication,
} from "@/data/hiring/intake";
import { listedFeedJobsTx, listedRolesTx, profileFileTx, publicRoleTx, type PublicRole, type PublicRoleDetail } from "@/data/hiring/public-roles";
import { getDb } from "@/data/platform/db";
import { TURNSTILE_ACTION, turnstileSiteKey, verifyHuman } from "@/data/platform/captcha";
import { type AssessmentKey } from "@/data/hiring/assessments";
import { asStoredFile, deleteStored, storeUploads } from "./stored-files";
import { acknowledgeTx, recordMisconfiguredTx } from "./acknowledgment";
import { runAfterResponse } from "@/data/http/after-response";
import { sendNewApplicantAlerts } from "./applicant-alerts";
import { canEmailLinks, sendAfterResponse } from "./applicant";
import type { QueuedSystemMessage } from "./messages";
import { PUBLIC_ACTOR } from "./index";
import { type IntakeRequest, validate, isFileField, formChanged, refusedFields } from "./public-application-check";
import { recordRefused, withPublicIntake } from "./public-intake-record";

/**
 * The public gate (AD-E4-1, AD-E4-3, AD-E4-4): the application form's reads
 * and its one write, for someone not signed in. `withAccess` refuses the
 * public actor; this module is the only way it acts. Every intake and every
 * refusal is recorded with no user and `details.actor: "public"`, ids, enum
 * values and counts only (INV-9, AD-15): never a name, email, file name,
 * network address or token. Nothing here logs applicant data (E04-REQ-40).
 */

export type { PublicRole, PublicRoleDetail };
export { INTAKE_CONFIRMATION, TURNSTILE_ACTION, turnstileSiteKey };

export const NOT_TAKING_APPLICATIONS = "This role isn't taking applications right now.";
export const HUMAN_CHECK_FAILED = "We couldn't confirm you're a person. Try again.";
export const HUMAN_CHECK_UNAVAILABLE = "We couldn't check the form just now. Please try again in a few minutes.";
export const FORM_CHANGED = "This form changed while you were filling it in. Reload the page to see its questions.";
export const INTAKE_STORAGE_FAILED = "We couldn't save your files. Nothing was sent. Try again in a few minutes.";

/** E04-REQ-02: the `/jobs` list. Role titles and public descriptions only; no applicant data, so no event. */
export async function listJobs(now: Date = new Date()): Promise<PublicRole[]> {
  return getDb().transaction((tx) => listedRolesTx(tx, now));
}

/** The job feed's jobs: what `/jobs` lists, with each role's first opening day. Public fields only, so no event. */
export async function listFeedJobs(now: Date = new Date()) {
  return getDb().transaction((tx) => listedFeedJobsTx(tx, now));
}

/** E04-REQ-03, 04, 24: one listed role with its steps and form questions, or null (unknown, Draft, closed or offline all look the same). No event. */
export async function getJob(roleId: string, now: Date = new Date()): Promise<PublicRoleDetail | null> {
  return getDb().transaction((tx) => publicRoleTx(tx, roleId, now));
}

/** Where a listed role's candidate profile file is kept, or null. A public address the role's staff chose to share, so no event. */
export async function getProfileFile(roleId: string, now: Date = new Date()): Promise<string | null> {
  return getDb().transaction((tx) => profileFileTx(tx, roleId, now));
}

export type IntakeBody = { ok: true; message: string } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };

export type IntakeAnswer = {
  status: 200 | 400 | 404 | 409 | 503;
  body: IntakeBody;
  /** Documents saved by this submission, for text extraction after the response. */
  documentIds: string[];
};

/** E04-REQ-11: new, repeat, honeypot and rate-limited submissions all get exactly this. */
const accepted = (documentIds: string[] = []): IntakeAnswer => ({
  status: 200,
  body: { ok: true, message: INTAKE_CONFIRMATION },
  documentIds,
});
const refused = (status: 400 | 404 | 409 | 503, code: string, message: string, fields?: Record<string, string>): IntakeAnswer => ({
  status,
  body: { ok: false, error: { code, message, ...(fields ? { fields } : {}) } },
  documentIds: [],
});

/**
 * Thrown inside the save transaction to roll it back (with the rate-limit
 * attempt it counted) when the submission is refused there: a limit reached
 * since the read-only check, or a role no longer listed.
 */
class IntakeRolledBack extends Error {
  constructor(readonly reason: Exclude<RateCheck, "ok"> | "not_listed") {
    super(reason);
  }
}

/** The intake's own log events for storing and cleaning up its files (E04-REQ-40: no applicant data). */
const INTAKE_FILE_EVENTS = { storeFailed: "intake.store_failed", deleteFailed: "intake.orphan_delete_failed" } as const;

/**
 * E04-REQ-03, 05, 06, 08..13 (AD-E4-3): one application from the public form,
 * after the route's same-origin and size checks. In order: honeypot → role
 * listed → Turnstile → fields and files (in memory) → rate limits (read
 * only) → store files → one transaction (the rate-limit attempt counted,
 * person, application, documents, history, the acknowledgment with a fresh
 * personal link queued (story 4.5), `application.applied`); the
 * acknowledgment is sent after the response. Only submissions that pass
 * validation and are saved (or recorded as a repeat) count toward the rate
 * limits, so junk posts with someone's email cannot block them, and a
 * submission that fails after validation (storage, a changed form, a role
 * that stopped taking applications) uses no slot: its attempt is rolled back
 * with the save (E04-REQ-13).
 * A repeat for the same email and role saves nothing new (`application.apply_repeated`),
 * gets the acknowledgment again with a fresh link while its link would still
 * work, and answers like a new one. Stored files are deleted whenever the
 * transaction does not keep them. Unexpected failures throw.
 */
export async function submitApplication(request: IntakeRequest, now: Date = new Date()): Promise<IntakeAnswer> {
  const { roleId } = request;
  if ((request.fields[INTAKE_FIELDS.honeypot] ?? "").length > 0) {
    await recordRefused(request, "honeypot", {}, now);
    return accepted();
  }
  const job = await getJob(roleId, now);
  if (!job) {
    await recordRefused(request, "not_listed", {}, now);
    return refused(404, "not_found", NOT_TAKING_APPLICATIONS);
  }
  const human = await verifyHuman(request.fields[INTAKE_FIELDS.turnstile] || null, request.ip);
  if (human === "unavailable") {
    // Turnstile is down: not the applicant's fault, so nothing is recorded against them.
    return refused(503, "human_check_unavailable", HUMAN_CHECK_UNAVAILABLE);
  }
  if (human === "failed") {
    await recordRefused(request, "turnstile", {}, now);
    return refused(400, "human_check_failed", HUMAN_CHECK_FAILED);
  }

  const valid = await validate(request, job);
  if ("fields" in valid) {
    const fileProblem = Object.keys(valid.fields).some(isFileField);
    await recordRefused(request, fileProblem ? "file" : "invalid_input", { fields: refusedFields(valid.fields) }, now);
    if (formChanged(valid.fields, request)) return refused(409, "form_changed", FORM_CHANGED);
    return refused(400, "invalid_input", "Check the highlighted fields.", valid.fields);
  }

  const keys = await applyKeys(request.ip, valid.input.email, roleId);
  // Read only: a limited submission is refused before anything is stored; the attempt is counted in the save transaction.
  const rate = await getDb().transaction((tx) => countRateTx(tx, keys, now));
  if (rate !== "ok") {
    await recordRefused(request, rate, {}, now);
    return accepted();
  }

  const kept = await storeUploads(valid.files, INTAKE_FILE_EVENTS);
  if (!kept) return refused(503, "storage_failed", INTAKE_STORAGE_FAILED);
  const { store } = kept;
  const stored: StoredIntakeFile[] = kept.stored.filter((s) => s.upload.field === "resume" || s.upload.field === "coverLetter").map(asStoredFile);
  const resultFiles = kept.stored
    .filter((s) => s.upload.field !== "resume" && s.upload.field !== "coverLetter")
    .map((s) => ({ ...asStoredFile(s), assessment: s.upload.field as AssessmentKey }));
  const cleanUp = () => deleteStored(store, kept.stored.map((s) => s.storageKey), INTAKE_FILE_EVENTS.deleteFailed);

  const bucket = elapsedBucket(request.fields[INTAKE_FIELDS.startedAt], now);
  // Story 4.5: the acknowledgment is queued in the intake transaction (checked once: a missing BETTER_AUTH_URL is logged, nothing is
  // sent, and a new application records the failure for staff like any other queue failure, E04-REQ-16).
  const acknowledge = canEmailLinks();
  const save = () =>
    withPublicIntake<SubmittedApplication & { acknowledgment: QueuedSystemMessage | null }>(
      {
        action: "application.applied",
        record: { type: "application", id: (a) => a.applicationId },
        details: (a) => ({
          roleId: a.roleId,
          applicationId: a.applicationId,
          personId: a.personId,
          setupVersionId: a.setupVersionId,
          stageId: a.stageId,
          samePerson: a.samePerson,
          unarchived: a.unarchived,
          documentCount: a.documentIds.length,
          formQuestionCount: a.formQuestionCount,
          openStepCount: a.openStepCount,
          assessmentCount: a.assessmentCount,
          resultFileCount: a.resultFileCount,
          elapsedBucket: bucket,
        }),
      },
      async (tx) => {
        // Bounds the wait on another submission's rate-limit lock; a timeout is a save failure like any other (files deleted).
        await tx.execute(sql`set local lock_timeout = '5s'`);
        // E04-REQ-13: counted here, so a failure or refusal below rolls the attempt back with the save.
        const limited = await recordAttemptTx(tx, keys, now);
        if (limited !== "ok") throw new IntakeRolledBack(limited);
        const submitted = await submitApplicationTx(tx, roleId, valid.input, stored, request.answers ?? {}, { results: valid.assessments, files: resultFiles });
        if (!submitted) throw new IntakeRolledBack("not_listed");
        if (!acknowledge) {
          // E04-REQ-16: recorded for staff in a savepoint; a failure to record never loses the application.
          await recordMisconfiguredTx(tx, submitted.applicationId, now);
          return { ...submitted, acknowledgment: null };
        }
        return { ...submitted, acknowledgment: await acknowledgeTx(tx, submitted.applicationId, now) };
      },
    );

  try {
    let saved: Awaited<ReturnType<typeof save>>;
    try {
      saved = await save();
    } catch (error) {
      // Two first applications with one new email at once: the loser runs again and finds the person.
      if (!isUniqueViolation(error)) throw error;
      saved = await save();
    }
    // OKR-1: sent in this request's after-response step; a failed send shows on the profile (Epic 5).
    sendAfterResponse([saved.acknowledgment]);
    // Epic 16 story 1: staff are told about a new application only, never a repeat; it can't fail this answer.
    runAfterResponse(() => sendNewApplicantAlerts(saved.applicationId));
    return accepted(saved.documentIds);
  } catch (error) {
    await cleanUp();
    if (error instanceof IntakeRolledBack) {
      await recordRefused(request, error.reason, {}, now);
      return error.reason === "not_listed" ? refused(404, "not_found", NOT_TAKING_APPLICATIONS) : accepted();
    }
    if (isHiringInputError(error) && error.code === "duplicate_application") {
      // E04-REQ-10, 11: nothing new, and the same answer as a new application.
      // Story 4.5: the acknowledgment again with a fresh personal link while the existing application's link would still work
      // (a closed one gets 4.2's plain link email instead; see acknowledgeTx).
      // E04-REQ-13: a repeat is a valid submission and counts toward the limits (its save rolled the attempt back, so it is counted here).
      const existing = error.details?.applicationId;
      let repeat: { limited: Exclude<RateCheck, "ok"> | null; queued: QueuedSystemMessage | null };
      try {
        repeat = await getDb().transaction(async (tx) => {
          await tx.execute(sql`set local lock_timeout = '5s'`);
          const limited = await recordAttemptTx(tx, keys, now);
          if (limited !== "ok") return { limited, queued: null };
          await recordAuditEvent(tx, {
            actorUserId: null,
            action: "application.apply_repeated",
            outcome: "allowed",
            recordType: "application",
            recordId: existing ?? null,
            details: { roleId, ...(existing ? { applicationId: existing } : {}), documentCount: 0, actor: PUBLIC_ACTOR.kind },
          });
          if (!existing) return { limited: null, queued: null };
          if (!acknowledge) {
            // E04-REQ-16: the email this repeat would have got is recorded as not sent (misconfigured), in a savepoint.
            await recordMisconfiguredTx(tx, existing, now);
            return { limited: null, queued: null };
          }
          return { limited: null, queued: await acknowledgeTx(tx, existing, now) };
        });
      } catch (repeatError) {
        // E04-REQ-11: a repeat always gets the same answer as a new application; the failure is logged (error kind only).
        console.error("intake.repeat_failed", errorFields(repeatError));
        return accepted();
      }
      if (repeat.limited) await recordRefused(request, repeat.limited, {}, now);
      sendAfterResponse([repeat.queued]);
      return accepted();
    }
    if (isHiringInputError(error) && error.code === "invalid_input") {
      // The role's form questions changed between the check and the save: ask again with the new ones.
      await recordRefused(request, "invalid_input", { fields: refusedFields(error.fields ?? {}) }, now);
      if (formChanged(error.fields ?? {}, request)) return refused(409, "form_changed", FORM_CHANGED);
      return refused(400, "invalid_input", error.message, error.fields);
    }
    if (isHiringInputError(error) && error.code === "role_not_accepting") {
      await recordRefused(request, "not_listed", {}, now);
      return refused(404, "not_found", NOT_TAKING_APPLICATIONS);
    }
    throw error;
  }
}
