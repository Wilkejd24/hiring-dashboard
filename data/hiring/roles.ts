import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { type RoleStatus } from "./model";
import { notArchivedSql } from "./archive";
import * as schema from "./schema";
import { defaultSetupDefinition, type SetupDefinition } from "./setup-definition";
import type { RoleDetailsInput } from "./role-input";

/**
 * Role operations (E02-REQ-01..09, 41, 46). Each takes an open transaction and
 * checks no permission: callers reach them through `data/access/roles.ts`.
 * The Hiring module never imports the data access layer.
 */

export type RoleSummary = {
  id: string;
  title: string;
  worksWithMinors: boolean;
  status: RoleStatus;
  attachmentCount: number | null;
  createdAt: Date;
  updatedAt: Date;
  /** When the role left Draft (version 1 locked); null while Draft. */
  openedAt: Date | null;
  /** Close-out (E02-REQ-49, E02-UX-18): set at Filled or Closed, cleared when a Closed role reopens. */
  closedAt: Date | null;
  closedByName: string | null;
  closeOutReason: string | null;
  closeOutDeclinedCount: number | null;
  /** E04-REQ-01: the public description on `/jobs`, or null. */
  publicDescription: string | null;
  /** E04-REQ-01: "Take applications online". */
  takesApplications: boolean;
  /** E11-REQ-05: optional listing fields (department, location, employment type). */
  department: string | null;
  location: string | null;
  employmentType: string | null;
  /** The role's card on `/jobs`: its one-line hook and chosen photo. */
  listingHook: string | null;
  cardPhoto: string | null;
  /** E13-REQ-20: apply-by date (church date, `YYYY-MM-DD`) and optional USD pay range. */
  applyBy: string | null;
  payMin: number | null;
  payMax: number | null;
  payUnit: string | null;
  /** Where the candidate profile file is kept; `/jobs/<id>/profile` forwards to it. */
  profileFile: string | null;
};

export type SetupVersionSummary = { id: string; version: number; definition: SetupDefinition; lockedAt: Date | null };

export type RoleDetail = RoleSummary & {
  currentVersion: SetupVersionSummary;
  /** Every application in the role, open or ended. */
  applicationCount: number;
  /** Applications with no outcome: what a close-out would decline (E02-UX-16). */
  openCount: number;
  /** Open applications by stage id, whichever setup version they applied under (E02-REQ-09). */
  openByStage: Record<string, number>;
  /** Of those, the ones whose candidate is archived, by stage id (E07-REQ-107). */
  archivedByStage: Record<string, number>;
};

export const roleIdSchema = z.uuid();

export const v1 = alias(schema.roleSetupVersion, "v1");

export const summaryColumns = {
  id: schema.role.id,
  title: schema.role.title,
  worksWithMinors: schema.role.worksWithMinors,
  status: schema.role.status,
  attachmentCount: schema.role.attachmentCount,
  createdAt: schema.role.createdAt,
  updatedAt: schema.role.updatedAt,
  openedAt: v1.lockedAt,
  closedAt: schema.role.closedAt,
  closedByName: sql<string | null>`(select ${user.name} from ${user} where ${user.id} = ${schema.role.closedBy})`,
  closeOutReason: schema.role.closeOutReason,
  closeOutDeclinedCount: schema.role.closeOutDeclinedCount,
  publicDescription: schema.role.publicDescription,
  takesApplications: schema.role.takesApplications,
  department: schema.role.department,
  location: schema.role.location,
  employmentType: schema.role.employmentType,
  listingHook: schema.role.listingHook,
  cardPhoto: schema.role.cardPhoto,
  applyBy: schema.role.applyBy,
  payMin: schema.role.payMin,
  payMax: schema.role.payMax,
  payUnit: schema.role.payUnit,
  profileFile: schema.role.profileFile,
};

function roleWithOpened(tx: Tx) {
  return tx
    .select(summaryColumns)
    .from(schema.role)
    .leftJoin(v1, and(eq(v1.roleId, schema.role.id), eq(v1.version, 1)));
}

export async function lockRole(tx: Tx, roleId: string) {
  if (!roleIdSchema.safeParse(roleId).success) return null;
  const [found] = await tx.select().from(schema.role).where(eq(schema.role.id, roleId)).for("update");
  return found ?? null;
}

export async function summary(tx: Tx, roleId: string): Promise<RoleSummary> {
  const [row] = await roleWithOpened(tx).where(eq(schema.role.id, roleId));
  return row;
}

/** The role's highest setup version: the one new candidates use. */
export async function currentVersionTx(tx: Tx, roleId: string, opts: { lock?: boolean } = {}): Promise<SetupVersionSummary> {
  const query = tx
    .select({
      id: schema.roleSetupVersion.id,
      version: schema.roleSetupVersion.version,
      definition: schema.roleSetupVersion.definition,
      lockedAt: schema.roleSetupVersion.lockedAt,
    })
    .from(schema.roleSetupVersion)
    .where(eq(schema.roleSetupVersion.roleId, roleId))
    .orderBy(desc(schema.roleSetupVersion.version))
    .limit(1);
  const [row] = opts.lock ? await query.for("update") : await query;
  if (!row) throw new Error(`role ${roleId} has no setup version`);
  return row;
}

/** E02-REQ-01, 02, 04: a Draft role with its flags and an unlocked version 1 of the default stages. */
export async function createRoleTx(tx: Tx, actorUserId: string, input: RoleDetailsInput): Promise<RoleDetail> {
  const now = new Date();
  const id = uuidv7();
  await tx.insert(schema.role).values({
    id,
    title: input.title,
    worksWithMinors: input.worksWithMinors,
    status: "draft",
    createdBy: actorUserId,
    createdAt: now,
    updatedAt: now,
  });
  await tx.insert(schema.roleSetupVersion).values({
    id: uuidv7(),
    roleId: id,
    version: 1,
    definition: defaultSetupDefinition(),
    lockedAt: null,
    createdBy: actorUserId,
    createdAt: now,
  });
  return (await getRoleTx(tx, id))!;
}

export const FILLED_MESSAGE = "A filled role can't be changed.";

/**
 * One role with its current setup version and counts, or null when unknown.
 * The counts include archived people (story 6.11): close-out declines their
 * open applications too and they keep their setup version, so the status
 * menu's decline-reason prompt and the setup editors must count them.
 */
export async function getRoleTx(tx: Tx, roleId: string): Promise<RoleDetail | null> {
  if (!roleIdSchema.safeParse(roleId).success) return null;
  const [role] = await roleWithOpened(tx).where(eq(schema.role.id, roleId));
  if (!role) return null;
  const currentVersion = await currentVersionTx(tx, roleId);
  const [{ count, openCount }] = await tx
    .select({
      count: sql<number>`count(*)::int`,
      openCount: sql<number>`(count(*) filter (where ${schema.application.outcome} is null))::int`,
    })
    .from(schema.application)
    .where(eq(schema.application.roleId, roleId));
  const rows = await tx
    .select({
      stageId: schema.application.stageId,
      count: sql<number>`count(*)::int`,
      archived: sql<number>`(count(*) filter (where not ${notArchivedSql}))::int`,
    })
    .from(schema.application)
    .where(and(eq(schema.application.roleId, roleId), isNull(schema.application.outcome)))
    .groupBy(schema.application.stageId);
  return {
    ...role,
    currentVersion,
    applicationCount: count,
    openCount,
    openByStage: Object.fromEntries(rows.map((r) => [r.stageId, r.count])),
    archivedByStage: Object.fromEntries(rows.map((r) => [r.stageId, r.archived])),
  };
}
