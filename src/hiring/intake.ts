import { and, asc, count, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { churchDate } from "@/src/core/church-date";
import type { Tx } from "@/src/platform/db";
import { addCandidateTx, type AddedCandidate } from "./candidates";
import { attachDocumentTx, type StoredFile } from "./documents";
import type { IntakeFormInput } from "./intake-form";
import { person as personTable } from "@/src/core/schema";
import { employmentTypeLabel, isListed, PAY_UNITS, shownHook, type EmploymentType, type PayUnit, type RoleStatus } from "./model";
import { currentVersionTx, roleIdSchema } from "./roles";
import { formQuestionsOf, type FormQuestion } from "./setup-definition";
import { recordResultsTx } from "./assessment-results";
import type { CheckedAssessment } from "./assessment-form";
import { attachResultFilesTx, openOnApplyTx, publicStepsOf, saveFormAnswersTx, type PublicStep, type StoredResultFile } from "./steps";
import * as schema from "./schema";
import { sourceLabel } from "./sources";

export * from "./intake-form";

/**
 * Public application intake (E04-REQ-02, 03, 08..13, AD-E4-3, AD-E4-4). Each
 * operation takes an open transaction and checks nothing about the caller:
 * `src/access/public.ts` runs them behind the public gate. The intake never
 * updates an existing person (D5): `addCandidateTx` links by email only.
 */

/** E04-REQ-13: per network address, applications an hour. */
export const APPLY_PER_ADDRESS_PER_HOUR = 10;
/** E04-REQ-13: per email and role, applications a day. */
export const APPLY_PER_EMAIL_ROLE_PER_DAY = 3;
/** Refusals per network address an hour that are still written to the audit log. */
export const RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR = 20;
/** Attempt rows older than this are deleted by the cron tick. */
export const ATTEMPT_RETENTION_MS = 2 * 24 * 60 * 60 * 1000;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export type PublicRole = {
  id: string;
  title: string;
  publicDescription: string;
  /** E11-REQ-05: optional listing fields; null when not set. */
  department: string | null;
  location: string | null;
  employmentType: EmploymentType | null;
  /** The `/jobs` card: one line under the title (`shownHook`), and the chosen built-in photo (null: a default). */
  listingHook: string | null;
  cardPhoto: string | null;
  /** E13-REQ-20: last day the role is listed (`YYYY-MM-DD`, church date), and the optional USD pay range. */
  applyBy: string | null;
  payMin: number | null;
  payMax: number | null;
  payUnit: PayUnit | null;
  /** E12-REQ-11: when the role last changed, for the sitemap. */
  updatedAt: Date;
};

const publicColumns = {
  id: schema.role.id,
  title: schema.role.title,
  publicDescription: schema.role.publicDescription,
  department: schema.role.department,
  location: schema.role.location,
  employmentType: schema.role.employmentType,
  listingHook: schema.role.listingHook,
  // Of everything in `role_posts`, only this line is public.
  writtenHook: sql<string | null>`${schema.rolePosts.written} ->> 'hook'`,
  cardPhoto: schema.role.cardPhoto,
  applyBy: schema.role.applyBy,
  payMin: schema.role.payMin,
  payMax: schema.role.payMax,
  payUnit: schema.role.payUnit,
  updatedAt: schema.role.updatedAt,
  status: schema.role.status,
  takesApplications: schema.role.takesApplications,
};

/** A role's public fields, with the AI-written hook joined in: one query. */
const selectPublic = (tx: Tx) => tx.select(publicColumns).from(schema.role).leftJoin(schema.rolePosts, eq(schema.rolePosts.roleId, schema.role.id));

function toPublic(r: {
  id: string;
  title: string;
  publicDescription: string | null;
  department: string | null;
  location: string | null;
  employmentType: string | null;
  listingHook: string | null;
  writtenHook: string | null;
  cardPhoto: string | null;
  applyBy: string | null;
  payMin: number | null;
  payMax: number | null;
  payUnit: string | null;
  updatedAt: Date;
}): PublicRole {
  return {
    id: r.id,
    title: r.title,
    publicDescription: r.publicDescription ?? "",
    department: r.department,
    location: r.location,
    employmentType: employmentTypeLabel(r.employmentType) ? (r.employmentType as EmploymentType) : null,
    listingHook: shownHook(r.listingHook, r.writtenHook),
    cardPhoto: r.cardPhoto,
    applyBy: r.applyBy,
    payMin: r.payMin,
    payMax: r.payMax,
    payUnit: PAY_UNITS.some((u) => u.value === r.payUnit) ? (r.payUnit as PayUnit) : null,
    updatedAt: r.updatedAt,
  };
}

/**
 * E04-REQ-02, E13-REQ-22: roles that are Open with "Take applications online"
 * on and not past their apply-by date (church date of `now`), by title. The
 * date rule is the SQL twin of `isListed`; a test keeps them in step.
 */
export async function listedRolesTx(tx: Tx, now: Date = new Date()): Promise<PublicRole[]> {
  const today = churchDate(now);
  const rows = await selectPublic(tx)
    .where(and(eq(schema.role.status, "open"), eq(schema.role.takesApplications, true), or(isNull(schema.role.applyBy), gte(schema.role.applyBy, today))))
    .orderBy(asc(schema.role.title), asc(schema.role.id));
  return rows.map(toPublic);
}

/** The listed roles with the day each was first opened, for the job feed (./job-feed.ts). */
export async function listedFeedJobsTx(tx: Tx, now: Date = new Date()): Promise<(PublicRole & { openedAt: Date | null })[]> {
  const jobs = await listedRolesTx(tx, now);
  if (jobs.length === 0) return [];
  const first = await tx
    .select({ roleId: schema.roleSetupVersion.roleId, lockedAt: schema.roleSetupVersion.lockedAt })
    .from(schema.roleSetupVersion)
    .where(and(inArray(schema.roleSetupVersion.roleId, jobs.map((j) => j.id)), eq(schema.roleSetupVersion.version, 1)));
  const opened = new Map(first.map((f) => [f.roleId, f.lockedAt]));
  return jobs.map((j) => ({ ...j, openedAt: opened.get(j.id) ?? null }));
}

/**
 * The apply page's role (story 4.3): its candidate steps in order (INV-4,
 * title, kind and instructions only) and the form's own questions, both from
 * the current setup version.
 */
export type PublicRoleDetail = PublicRole & { steps: PublicStep[]; formQuestions: FormQuestion[]; openedAt: Date | null };

/** E04-REQ-03, 04, 24: one role's public page, or null when unknown or not listed (the page says it isn't taking applications). */
export async function publicRoleTx(tx: Tx, roleId: string, now: Date = new Date()): Promise<PublicRoleDetail | null> {
  if (!roleIdSchema.safeParse(roleId).success) return null;
  const [row] = await selectPublic(tx).where(eq(schema.role.id, roleId));
  if (!row || !isListed(row, churchDate(now))) return null;
  return detailTx(tx, row);
}

async function detailTx(tx: Tx, row: Parameters<typeof toPublic>[0]): Promise<PublicRoleDetail> {
  const { definition } = await currentVersionTx(tx, row.id);
  // E12-REQ-12: the day the role was first opened is when its first setup version was locked.
  const [first] = await tx
    .select({ lockedAt: schema.roleSetupVersion.lockedAt })
    .from(schema.roleSetupVersion)
    .where(and(eq(schema.roleSetupVersion.roleId, row.id), eq(schema.roleSetupVersion.version, 1)));
  return { ...toPublic(row), steps: publicStepsOf(definition), formQuestions: formQuestionsOf(definition), openedAt: first?.lockedAt ?? null };
}

/**
 * E12-REQ-06: the same shape as `publicRoleTx`, for staff only: the role in any
 * status (Draft included), with its status, or null when unknown. The caller
 * must have checked the staff permission; nothing here is public.
 */
export async function previewRoleTx(tx: Tx, roleId: string, now: Date = new Date()): Promise<(PublicRoleDetail & { status: RoleStatus; listed: boolean }) | null> {
  if (!roleIdSchema.safeParse(roleId).success) return null;
  const [row] = await selectPublic(tx).where(eq(schema.role.id, roleId));
  if (!row) return null;
  return { ...(await detailTx(tx, row)), status: row.status as RoleStatus, listed: isListed(row, churchDate(now)) };
}

const encoder = new TextEncoder();
const MIN_SECRET_LENGTH = 32;

/**
 * AD-E4-4: the rate-limit key, HMAC-SHA256 with `FILE_LINK_SECRET` over
 * `intake:<value>`, hex. No address or email is stored in clear. A missing
 * or short secret fails closed (throws).
 */
export async function intakeKeyHash(value: string, secret: string | undefined = process.env.FILE_LINK_SECRET): Promise<string> {
  if (!secret || secret.length < MIN_SECRET_LENGTH) throw new Error("FILE_LINK_SECRET is not set (at least 32 characters).");
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(`intake:${value}`)));
  return [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The keys one application counts against: its network address, and its email with the role. */
export async function applyKeys(ip: string | null, email: string | null, roleId: string) {
  return {
    address: ip ? await intakeKeyHash(`ip:${ip}`) : null,
    emailRole: email ? await intakeKeyHash(`email-role:${email.trim().toLowerCase()}:${roleId}`) : null,
  };
}

export type RateCheck = "ok" | "rate_ip" | "rate_email";

async function countSince(tx: Tx, kind: schema.IntakeAttemptKind, keyHash: string, since: Date): Promise<number> {
  const [row] = await tx
    .select({ n: count() })
    .from(schema.intakeAttempt)
    .where(and(eq(schema.intakeAttempt.kind, kind), eq(schema.intakeAttempt.keyHash, keyHash), gte(schema.intakeAttempt.createdAt, since)));
  return Number(row?.n ?? 0);
}

async function applyRate(tx: Tx, keys: { address: string | null; emailRole: string | null }, now: Date): Promise<RateCheck> {
  if (keys.address && (await countSince(tx, "apply", keys.address, new Date(now.getTime() - HOUR_MS))) >= APPLY_PER_ADDRESS_PER_HOUR) return "rate_ip";
  if (keys.emailRole && (await countSince(tx, "apply", keys.emailRole, new Date(now.getTime() - DAY_MS))) >= APPLY_PER_EMAIL_ROLE_PER_DAY) return "rate_email";
  return "ok";
}

/**
 * E04-REQ-13, read only: whether an application with these keys would be
 * refused now (the 11th from one address in an hour, the 4th for one email
 * and role in a day). Counts nothing, so the caller can refuse a limited
 * submission before storing its files; the attempt itself is counted by
 * `recordAttemptTx` in the save transaction.
 */
export async function countRateTx(tx: Tx, keys: { address: string | null; emailRole: string | null }, now: Date = new Date()): Promise<RateCheck> {
  return applyRate(tx, keys, now);
}

/**
 * E04-REQ-13: in the transaction that saves the application (or records a
 * repeat), checks the limits again and counts the attempt (one row per key)
 * when allowed; a refused one is not counted. Because the row is written in
 * that transaction, a save that fails or is refused later (storage, a
 * changed form, a role that stopped taking applications) rolls the attempt
 * back with it and uses no slot. Concurrent checks of one key wait on a
 * transaction-scoped advisory lock, held until the save commits.
 */
export async function recordAttemptTx(tx: Tx, keys: { address: string | null; emailRole: string | null }, now: Date = new Date()): Promise<RateCheck> {
  const present = [keys.address, keys.emailRole].filter((k): k is string => Boolean(k)).sort();
  for (const k of present) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${k}, 0))`);
  const rate = await applyRate(tx, keys, now);
  if (rate !== "ok") return rate;
  if (present.length > 0) {
    await tx.insert(schema.intakeAttempt).values(present.map((keyHash) => ({ id: uuidv7(), kind: "apply" as const, keyHash, createdAt: now })));
  }
  return "ok";
}

/** E04-REQ-19 (AD-E4-4): "Email me my link again" per network address an hour. */
export const LINK_AGAIN_PER_ADDRESS_PER_HOUR = 10;
/** E04-REQ-19 (AD-E4-4): "Email me my link again" per email an hour. */
export const LINK_AGAIN_PER_EMAIL_PER_HOUR = 3;

/** The keys one "link again" request counts against: its network address, and its email. */
export async function linkAgainKeys(ip: string | null, email: string) {
  return {
    address: ip ? await intakeKeyHash(`ip:${ip}`) : null,
    email: await intakeKeyHash(`email:${email.trim().toLowerCase()}`),
  };
}

/**
 * E04-REQ-19: refuses the 11th "link again" from one address in an hour and
 * the 4th for one email in an hour (kind `link_again`). An allowed request is
 * counted before anything is issued; a refused one is not.
 */
export async function checkLinkAgainRateTx(tx: Tx, keys: { address: string | null; email: string }, now: Date = new Date()): Promise<RateCheck> {
  const present = [keys.address, keys.email].filter((k): k is string => Boolean(k)).sort();
  for (const k of present) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`link_again:${k}`}, 0))`);
  const since = new Date(now.getTime() - HOUR_MS);
  if (keys.address && (await countSince(tx, "link_again", keys.address, since)) >= LINK_AGAIN_PER_ADDRESS_PER_HOUR) return "rate_ip";
  if ((await countSince(tx, "link_again", keys.email, since)) >= LINK_AGAIN_PER_EMAIL_PER_HOUR) return "rate_email";
  await tx.insert(schema.intakeAttempt).values(present.map((keyHash) => ({ id: uuidv7(), kind: "link_again" as const, keyHash, createdAt: now })));
  return "ok";
}

/**
 * Counts one refused request from an address (kind `refused`) and returns how
 * many it has had in the last hour, this one included. The caller writes the
 * `intake.refused` audit event only up to RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR,
 * so one client cannot grow the permanent audit log without bound.
 */
export async function countRefusalTx(tx: Tx, addressKey: string, now: Date = new Date()): Promise<number> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`refused:${addressKey}`}, 0))`);
  await tx.insert(schema.intakeAttempt).values({ id: uuidv7(), kind: "refused", keyHash: addressKey, createdAt: now });
  const [row] = await tx
    .select({ n: count() })
    .from(schema.intakeAttempt)
    .where(
      and(
        eq(schema.intakeAttempt.kind, "refused"),
        eq(schema.intakeAttempt.keyHash, addressKey),
        gte(schema.intakeAttempt.createdAt, new Date(now.getTime() - HOUR_MS)),
      ),
    );
  return Number(row?.n ?? 0);
}

/** Deletes attempt rows older than 2 days (the cron tick). Returns how many. */
export async function pruneAttemptsTx(tx: Tx, now: Date = new Date()): Promise<number> {
  const deleted = await tx
    .delete(schema.intakeAttempt)
    .where(lt(schema.intakeAttempt.createdAt, new Date(now.getTime() - ATTEMPT_RETENTION_MS)))
    .returning({ id: schema.intakeAttempt.id });
  return deleted.length;
}

/** A file already checked and stored under `storageKey`, to attach in the intake transaction. */
export type StoredIntakeFile = StoredFile;

export type SubmittedApplication = AddedCandidate & {
  documentIds: string[];
  /** E04-REQ-24: how many form questions the application's version asked. */
  formQuestionCount: number;
  /** E04-REQ-27: how many steps opened on apply. */
  openStepCount: number;
  /** E04-REQ-34 (story 4.4): assessment results recorded from the form, and result files attached. */
  assessmentCount: number;
  resultFileCount: number;
};

/** E04-REQ-25, 34: the form's checked assessments and their stored result files. */
export type IntakeAssessments = { results: CheckedAssessment[]; files: StoredResultFile[] };

/**
 * E04-REQ-08, 09: creates (or links, never updates) the person and an
 * Applied application in the role's first stage on its current setup
 * version, attaches the stored files as documents (no uploader), stores the
 * answers to the version's form questions, opens its "open right after
 * applying" steps (story 4.3) and records the form's assessments with their
 * result files (story 4.4). Null
 * when the role is unknown. Throws HiringInputError `role_not_accepting`
 * when the role is not listed and `duplicate_application` for a repeat.
 */
export async function submitApplicationTx(
  tx: Tx,
  roleId: string,
  input: IntakeFormInput,
  files: StoredIntakeFile[],
  answers: Record<string, string> = {},
  assessments: IntakeAssessments = { results: [], files: [] },
): Promise<SubmittedApplication | null> {
  const added = await addCandidateTx(
    tx,
    roleId,
    { name: input.name, email: input.email, phone: input.phone, source: sourceLabel(input.source) },
    { origin: "applied", actorUserId: null, allowSamePerson: true },
  );
  if (!added) return null;
  // Story 15.1: first and last name on a person this form created (an existing person is never changed).
  if (!added.samePerson) {
    await tx.update(personTable).set({ firstName: input.firstName, lastName: input.lastName }).where(eq(personTable.id, added.personId));
  }
  // Story 15.1: the mailing address as given on this application (applicant data, purged with it).
  await tx
    .update(schema.application)
    .set({
      contactPhone: input.phone,
      addressLine1: input.addressLine1,
      addressLine2: input.addressLine2,
      addressCity: input.addressCity,
      addressState: input.addressState,
      addressPostalCode: input.addressPostalCode,
    })
    .where(eq(schema.application.id, added.applicationId));
  const documentIds: string[] = [];
  for (const file of files) {
    const attached = await attachDocumentTx(tx, { ...file, applicationId: added.applicationId, actorUserId: null });
    if (!attached) throw new Error("intake: the new application vanished");
    documentIds.push(attached.documentId);
  }
  // Story 4.3: the form answers and the open-on-apply steps, against the application's own version.
  const [version] = await tx
    .select({ definition: schema.roleSetupVersion.definition })
    .from(schema.roleSetupVersion)
    .where(eq(schema.roleSetupVersion.id, added.setupVersionId));
  const now = new Date();
  const formQuestionCount = await saveFormAnswersTx(tx, added.applicationId, version.definition, answers, now);
  const openStepCount = await openOnApplyTx(tx, added.applicationId, version.definition, now);
  // Story 4.4: the assessments filled in on the form (source `form`), each result file attached as a document.
  const resultDocuments = await attachResultFilesTx(tx, added.applicationId, assessments.files);
  documentIds.push(...resultDocuments.values());
  const recorded = await recordResultsTx(
    tx,
    added.applicationId,
    assessments.results.map((r) => ({ ...r, documentId: resultDocuments.get(r.assessment) ?? null })),
    "form",
    null,
    now,
  );
  return {
    ...added,
    documentIds,
    formQuestionCount,
    openStepCount,
    assessmentCount: recorded.length,
    resultFileCount: resultDocuments.size,
  };
}
