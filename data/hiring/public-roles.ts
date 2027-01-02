// What the public sees of a role: the listed jobs, one role's page and the staff preview of it.

import { and, asc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import type { Tx } from "@/data/platform/db";
import { employmentTypeLabel, isListed, PAY_UNITS, shownHook, type EmploymentType, type PayUnit, type RoleStatus } from "./model";
import { currentVersionTx, roleIdSchema } from "./roles";
import { formQuestionsOf, type FormQuestion } from "./setup-definition";
import { publicStepsOf, type PublicStep } from "./step-views";
import * as schema from "./schema";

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
  profileFile: schema.role.profileFile,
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
/** `hasProfile`: the role has a candidate profile file, reached at `profilePath` (the file's own address is never put on the page). */
export type PublicRoleDetail = PublicRole & { steps: PublicStep[]; formQuestions: FormQuestion[]; openedAt: Date | null; hasProfile: boolean };

/** E04-REQ-03, 04, 24: one role's public page, or null when unknown or not listed (the page says it isn't taking applications). */
export async function publicRoleTx(tx: Tx, roleId: string, now: Date = new Date()): Promise<PublicRoleDetail | null> {
  if (!roleIdSchema.safeParse(roleId).success) return null;
  const [row] = await selectPublic(tx).where(eq(schema.role.id, roleId));
  if (!row || !isListed(row, churchDate(now))) return null;
  return detailTx(tx, row);
}

async function detailTx(tx: Tx, row: Parameters<typeof toPublic>[0] & { profileFile: string | null }): Promise<PublicRoleDetail> {
  const { definition } = await currentVersionTx(tx, row.id);
  // E12-REQ-12: the day the role was first opened is when its first setup version was locked.
  const [first] = await tx
    .select({ lockedAt: schema.roleSetupVersion.lockedAt })
    .from(schema.roleSetupVersion)
    .where(and(eq(schema.roleSetupVersion.roleId, row.id), eq(schema.roleSetupVersion.version, 1)));
  return { ...toPublic(row), steps: publicStepsOf(definition), formQuestions: formQuestionsOf(definition), openedAt: first?.lockedAt ?? null, hasProfile: Boolean(row.profileFile) };
}

/** Where a listed role's candidate profile file is kept, or null when the role is unknown, not listed or has none. */
export async function profileFileTx(tx: Tx, roleId: string, now: Date = new Date()): Promise<string | null> {
  if (!roleIdSchema.safeParse(roleId).success) return null;
  const [row] = await tx
    .select({ profileFile: schema.role.profileFile, status: schema.role.status, takesApplications: schema.role.takesApplications, applyBy: schema.role.applyBy })
    .from(schema.role)
    .where(eq(schema.role.id, roleId));
  if (!row || !isListed(row, churchDate(now))) return null;
  return row.profileFile;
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
