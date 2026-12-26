import { sql } from "drizzle-orm";
import * as z from "zod";
import { recordAuditEvent } from "@/src/core/audit";
import { checkApplicationFile, checkResultFile } from "@/src/core/document-types";
import { isUniqueViolation } from "@/src/core/errors";
import { errorFields } from "@/src/core/log";
import { isHiringInputError } from "@/src/hiring/errors";
import {
  applyKeys,
  countRateTx,
  recordAttemptTx,
  countRefusalTx,
  RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR,
  pruneAttemptsTx,
  type RateCheck,
} from "@/src/hiring/intake-rate-limits";
import {
  elapsedBucket,
  INTAKE_CONFIRMATION,
  INTAKE_FIELDS,
  intakeFormSchema,
  submitApplicationTx,
  type StoredIntakeFile,
  type SubmittedApplication,
} from "@/src/hiring/intake";
import { listedFeedJobsTx, listedRolesTx, publicRoleTx, type PublicRole, type PublicRoleDetail } from "@/src/hiring/public-roles";
import { fullName, type IntakeFormInput } from "@/src/hiring/intake-form";
import { getDb, type Db, type Tx } from "@/src/platform/db";
import { TURNSTILE_ACTION, turnstileSiteKey, verifyHuman } from "@/src/platform/captcha";
import { answerField, checkAnswers } from "@/src/hiring/answers";
import { assessmentFileField, assessmentKeys, type AssessmentKey } from "@/src/hiring/assessments"; import { checkAssessments, type CheckedAssessment } from "@/src/hiring/assessment-form";
import { asStoredFile, deleteStored, storeUploads, type CheckedUpload } from "./stored-files";
import { acknowledgeTx, recordMisconfiguredTx } from "./acknowledgment";
import { runAfterResponse } from "@/src/http/after-response";
import { sendNewApplicantAlerts } from "./applicant-alerts";
import { canEmailLinks, sendAfterResponse } from "./applicant";
import type { QueuedSystemMessage } from "./messages";
import { INTAKE_PRUNE_ACTOR, PUBLIC_ACTOR, recordSystemEvent } from "./index";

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

/**
 * Runs `run` in one transaction and writes its allowed event in the same
 * transaction (AD-E4-1), with no user and `details.actor: "public"`. Null or
 * undefined from `run` writes nothing. Used only by the public intake.
 */
export async function withPublicIntake<T>(
  request: {
    action: string;
    record: { type: string; id?: string | null | ((result: NonNullable<T>) => string | null) };
    details?: (result: NonNullable<T>) => Record<string, unknown>;
  },
  run: (tx: Tx) => Promise<T>,
  db: Db = getDb(),
): Promise<T> {
  return db.transaction(async (tx) => {
    const result = await run(tx);
    if (result === null || result === undefined) return result;
    const { id } = request.record;
    await recordAuditEvent(tx, {
      actorUserId: null,
      action: request.action,
      outcome: "allowed",
      recordType: request.record.type,
      recordId: typeof id === "function" ? id(result) : (id ?? null),
      details: { ...(request.details?.(result) ?? {}), actor: PUBLIC_ACTOR.kind },
    });
    return result;
  });
}

/** Reasons an intake is refused (`intake.refused` details.reason). */
export const intakeRefusals = ["honeypot", "not_listed", "turnstile", "rate_ip", "rate_email", "invalid_input", "file"] as const;
export type IntakeRefusal = (typeof intakeRefusals)[number];

const uuid = z.uuid();

/**
 * Records `intake.refused` (INV-9), at most RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR
 * times an hour per network address: each refusal is counted in
 * `intake_attempt` (kind `refused`, hashed address); past the cap the request
 * is refused the same way but nothing more is written to the permanent audit
 * log. A request with no address is always recorded.
 */
async function recordRefused(request: { roleId: string; ip: string | null }, reason: IntakeRefusal, extra: Record<string, unknown> = {}, now: Date = new Date()) {
  const id = uuid.safeParse(request.roleId).success ? request.roleId : null;
  const { address } = await applyKeys(request.ip, null, request.roleId);
  await getDb().transaction(async (tx) => {
    if (address && (await countRefusalTx(tx, address, now)) > RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR) return;
    await recordAuditEvent(tx, {
      actorUserId: null,
      action: "intake.refused",
      outcome: "refused",
      recordType: "role",
      recordId: id,
      details: { ...extra, reason, ...(id ? { roleId: id } : {}), actor: PUBLIC_ACTOR.kind },
    });
  });
}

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

export type IntakeBody = { ok: true; message: string } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };

export type IntakeAnswer = {
  status: 200 | 400 | 404 | 409 | 503;
  body: IntakeBody;
  /** Documents saved by this submission, for text extraction after the response. */
  documentIds: string[];
};

export type IntakeRequest = {
  roleId: string;
  /** The form's text fields, by name (INTAKE_FIELDS). */
  fields: Record<string, string>;
  resume: File | null;
  coverLetter: File | null;
  /** E04-REQ-24: the answers to the role's form questions, by field name (`q_<questionId>`). */
  answers?: Record<string, string>;
  /** E04-REQ-25, 34: the assessment fields, by field name (`a_<key>_<field>`). */
  assessments?: Record<string, string>;
  /** E04-REQ-34: a result file per assessment (`a_<key>_file`). */
  resultFiles?: Partial<Record<AssessmentKey, File>>;
  /** The network address (`cf-connecting-ip`), or null when there is none. */
  ip: string | null;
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

type CheckedFile = CheckedUpload & { field: "resume" | "coverLetter" | AssessmentKey };

/** E04-REQ-24: only the answers to the role's current questions; any other `q_` field is ignored. */
function ownAnswers(request: IntakeRequest, job: PublicRoleDetail): Record<string, string> {
  const posted = request.answers ?? {};
  const out: Record<string, string> = {};
  for (const q of job.formQuestions) {
    const key = answerField(q.id);
    if (Object.hasOwn(posted, key)) out[key] = posted[key];
  }
  return out;
}

/**
 * True when a form-answer field message names a question the submitted form
 * did not have (its questions changed after the page loaded): the form can't
 * show that message, so the applicant is asked to reload.
 */
function formChanged(fields: Record<string, string>, request: IntakeRequest): boolean {
  const posted = request.answers ?? {};
  return Object.keys(fields).some((k) => k.startsWith("q_") && !Object.hasOwn(posted, k));
}

/** Name, email, phone and mailing address, the role's form questions, the assessments, then each file (E04-REQ-05, 06, 24, 25, 34). All field messages at once. */
async function validate(
  request: IntakeRequest,
  job: PublicRoleDetail,
): Promise<{ input: IntakeFormInput; files: CheckedFile[]; assessments: CheckedAssessment[] } | { fields: Record<string, string> }> {
  const fields: Record<string, string> = {};
  const parsed = intakeFormSchema.safeParse({
    firstName: request.fields[INTAKE_FIELDS.firstName] ?? "",
    lastName: request.fields[INTAKE_FIELDS.lastName] ?? "",
    email: request.fields[INTAKE_FIELDS.email] ?? "",
    phone: request.fields[INTAKE_FIELDS.phone],
    addressLine1: request.fields[INTAKE_FIELDS.addressLine1],
    addressLine2: request.fields[INTAKE_FIELDS.addressLine2],
    addressCity: request.fields[INTAKE_FIELDS.addressCity],
    addressState: request.fields[INTAKE_FIELDS.addressState],
    addressPostalCode: request.fields[INTAKE_FIELDS.addressPostalCode],
    source: request.fields[INTAKE_FIELDS.source],
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
  }
  const answers = checkAnswers(job.formQuestions, ownAnswers(request, job));
  if (!answers.ok) Object.assign(fields, answers.fields);
  const files: CheckedFile[] = [];
  for (const field of ["resume", "coverLetter"] as const) {
    const file = request[field];
    if (!file || file.size === 0) {
      if (field === "resume") fields.resume = "Choose your resume.";
      continue;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = checkApplicationFile(file.name, bytes.byteLength, bytes);
    if (!check.ok) fields[field] = check.message;
    else files.push({ field, fileName: check.fileName, mediaType: check.mediaType, bytes });
  }
  // Story 4.4: the five optional assessments and their result files (PDF, JPEG or PNG, 10 MB).
  const withFile = new Set<AssessmentKey>();
  for (const key of assessmentKeys) {
    const file = request.resultFiles?.[key];
    // Only the browser's empty part for a file input left blank is skipped; a named empty file is refused.
    if (!file || (file.size === 0 && file.name === "")) continue;
    withFile.add(key);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = checkResultFile(file.name, bytes.byteLength, bytes);
    if (!check.ok) fields[assessmentFileField(key)] = check.message;
    else files.push({ field: key, fileName: check.fileName, mediaType: check.mediaType, bytes });
  }
  const assessments = checkAssessments(request.assessments ?? {}, withFile);
  if (!assessments.ok) Object.assign(fields, assessments.fields);
  if (!parsed.success || !assessments.ok || Object.keys(fields).length > 0) return { fields };
  return { input: { ...parsed.data, name: fullName(parsed.data.firstName, parsed.data.lastName) }, files, assessments: assessments.results };
}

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

/** A field message about a file: the resume, the cover letter or a result file. */
const isFileField = (key: string) => key === "resume" || key === "coverLetter" || key.endsWith("_file");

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
    await recordRefused(request, fileProblem ? "file" : "invalid_input", { fields: Object.keys(valid.fields).sort() }, now);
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
      await recordRefused(request, "invalid_input", { fields: Object.keys(error.fields ?? {}).sort() }, now);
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

/**
 * The cron tick (AD-E4-4): deletes intake attempt rows older than 2 days as
 * the `system` actor. Records `intake_attempt.pruned` with the count when
 * any were deleted. Never throws.
 */
export async function pruneIntakeAttempts(now: Date = new Date()): Promise<number> {
  try {
    return await getDb().transaction(async (tx) => {
      const n = await pruneAttemptsTx(tx, now);
      if (n > 0) {
        await recordSystemEvent(tx, INTAKE_PRUNE_ACTOR, { action: "intake_attempt.pruned", record: { type: "intake_attempt", id: null }, details: { count: n } });
      }
      return n;
    });
  } catch (error) {
    console.error("intake_prune.failed", errorFields(error));
    return 0;
  }
}
