import { optionalEmailSchema } from "@/src/core/email";
import { optionalPhoneSchema } from "@/src/core/phone";
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { churchDate } from "@/src/core/church-date";
import { person } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { HiringInputError } from "./errors";
import {
  acceptsCandidates,
  acceptsImport,
  isListed,
  roleStatusLabel,
  type ApplicationOrigin,
  type ApplicationOutcome,
  type ApplicationRating,
  type RoleStatus,
} from "./model";
import { currentVersionTx, roleIdSchema } from "./roles";
import * as schema from "./schema";
import { stageLabel, type SetupDefinition, type Stage, type StageLabel } from "./setup-definition";
import { appendHistoryTx } from "./history";

export { appendHistoryTx, type HistoryEntry } from "./history";

/**
 * Applicant and application operations (E02-REQ-07, 10..15, 40, 47, 51, 52).
 * Each takes an open transaction and checks no permission: callers reach them
 * through `src/access/candidates.ts`. An applicant is a Core `person` matched
 * by lowercased email (AD-14).
 */

export const applicationIdSchema = z.uuid();

/** Blank text becomes null; text is trimmed. */
const optionalText = (max: number, message: string) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || null : (v ?? null)),
    z.string().max(max, { error: message }).nullable(),
  );


export const candidateSchema = z.object({
  name: z
    .string({ error: "Enter the candidate's name." })
    .trim()
    .min(1, { error: "Enter the candidate's name." })
    .max(120, { error: "Keep the name under 120 characters." }),
  email: optionalEmailSchema,
  phone: optionalPhoneSchema,
  source: optionalText(80, "Keep the source under 80 characters."),
});
export type CandidateInput = z.infer<typeof candidateSchema>;

/** What the profile shows for one other application of the same person (E02-REQ-14). */
export type OtherApplication = {
  id: string;
  roleId: string;
  roleTitle: string;
  stage: StageLabel;
  outcome: ApplicationOutcome | null;
  createdAt: Date;
};

/** The stages of each setup version of one role, by version number: where each application may move. */
export type VersionStages = Record<number, { id: string; name: string }[]>;

export type ApplicationListItem = {
  id: string;
  personId: string;
  name: string;
  hasEmail: boolean;
  stage: StageLabel;
  /** Sort key for stage order: position in the current version; removed stages after. */
  stageOrder: number;
  setupVersion: number;
  origin: ApplicationOrigin;
  source: string | null;
  outcome: ApplicationOutcome | null;
  rating: ApplicationRating | null;
  createdAt: Date;
  /** Story 9.1 (E09-REQ-01): null until a staff user first opens the profile. */
  firstOpenedAt: Date | null;
};

export type ApplicationDetail = {
  id: string;
  role: { id: string; title: string; status: RoleStatus };
  person: { id: string; name: string; email: string | null; phone: string | null };
  /** Story 15.1: the mailing address given on the application form, as display lines; null when none was given. */
  address: string[] | null;
  /** Story 15.1: the phone given on the application form (null for staff-added or imported candidates). */
  contactPhone: string | null;
  source: string | null;
  origin: ApplicationOrigin;
  outcome: ApplicationOutcome | null;
  /** Set exactly when `outcome` is (AD-21). */
  outcomeReason: string | null;
  decidedAt: Date | null;
  rating: ApplicationRating | null;
  stage: StageLabel;
  setupVersion: number;
  /** The role's newest setup version number (E02-UX-67). */
  currentSetupVersion: number;
  /** The stages of the application's own setup version, for the Move menu (E02-UX-65). */
  ownStages: Stage[];
  createdAt: Date;
  otherApplications: OtherApplication[];
};

export type VersionRow = { id: string; roleId: string; version: number; definition: SetupDefinition };

/** Every setup version of the listed roles, by version id (stage labels, AD-13). */
export async function versionsOf(tx: Tx, roleIds: string[]): Promise<Map<string, VersionRow>> {
  if (roleIds.length === 0) return new Map();
  const rows = await tx
    .select({
      id: schema.roleSetupVersion.id,
      roleId: schema.roleSetupVersion.roleId,
      version: schema.roleSetupVersion.version,
      definition: schema.roleSetupVersion.definition,
    })
    .from(schema.roleSetupVersion)
    .where(inArray(schema.roleSetupVersion.roleId, roleIds));
  return new Map(rows.map((r) => [r.id, r]));
}

/** The highest version per role, from rows `versionsOf` returned. */
export function currentByRole(versions: Map<string, VersionRow>): Map<string, VersionRow> {
  const current = new Map<string, VersionRow>();
  for (const v of versions.values()) {
    const best = current.get(v.roleId);
    if (!best || v.version > best.version) current.set(v.roleId, v);
  }
  return current;
}

async function lockAcceptingRole(tx: Tx, roleId: string, origin: ApplicationOrigin = "added") {
  if (!roleIdSchema.safeParse(roleId).success) return null;
  const [role] = await tx
    .select({
      id: schema.role.id,
      title: schema.role.title,
      status: schema.role.status,
      takesApplications: schema.role.takesApplications,
      applyBy: schema.role.applyBy,
    })
    .from(schema.role)
    .where(eq(schema.role.id, roleId))
    .for("update");
  if (!role) return null;
  // E02-REQ-33: an import goes into any role past Draft; by hand only Open and On hold (E02-REQ-47);
  // the public form only while the role is listed (E04-REQ-03).
  const accepts =
    origin === "imported" ? acceptsImport(role.status) : origin === "applied" ? isListed(role, churchDate(new Date())) : acceptsCandidates(role.status);
  if (!accepts) {
    const message =
      origin === "applied"
        ? "This role isn't taking applications."
        : role.status === "draft"
        ? origin === "imported"
          ? "Open the role to import candidates."
          : "Open the role to add candidates."
        : `This role is ${roleStatusLabel(role.status)}, so candidates can't be added.`;
    throw new HiringInputError("role_not_accepting", message, undefined, { status: role.status });
  }
  return role;
}

async function personByEmail(tx: Tx, email: string, opts: { lock?: boolean } = {}) {
  const query = tx
    .select({ id: person.id, name: person.name, archived: sql<boolean>`${person.archivedAt} is not null` })
    .from(person)
    .where(eq(sql`lower(${person.email})`, email.toLowerCase()))
    .limit(1);
  const [found] = opts.lock ? await query.for("update") : await query;
  return found ?? null;
}

export type SamePerson = {
  person: { id: string; name: string };
  /** The person's application in this role, when there is one (E02-REQ-40). */
  existingApplicationId: string | null;
  /** The other roles the person applied for, newest first (E02-UX-76). */
  otherRoles: { roleId: string; title: string }[];
};

/**
 * E02-REQ-13 / E02-UX-76: the applicant an added email address belongs to,
 * or null. Refuses roles that do not take candidates (E02-REQ-47).
 */
export async function findSamePersonTx(tx: Tx, roleId: string, email: string): Promise<SamePerson | null> {
  const role = await lockAcceptingRole(tx, roleId);
  if (!role) return null;
  const found = await personByEmail(tx, email);
  if (!found) return null;
  const apps = await tx
    .select({ id: schema.application.id, roleId: schema.role.id, title: schema.role.title })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(eq(schema.application.personId, found.id))
    .orderBy(desc(schema.application.createdAt));
  const existingApplicationId = apps.find((a) => a.roleId === roleId)?.id ?? null;
  // An archived person already in this role opens that (archived) profile instead.
  if (!existingApplicationId) refuseArchived(found);
  return {
    person: { id: found.id, name: found.name },
    existingApplicationId,
    otherRoles: apps.filter((a) => a.roleId !== roleId).map((a) => ({ roleId: a.roleId, title: a.title })),
  };
}

/**
 * Story 6.11: a hand add or an import never links to an archived person (the
 * new application would be hidden with them; the import preview skips such
 * rows first). The public form still links: archiving is per person, so a
 * spam sender's next application stays hidden.
 */
/** History `to` value of an `unarchived` entry the public form wrote (no staff actor). */
export const UNARCHIVED_BY_NEW_APPLICATION = "new_application";

function refuseArchived(found: { name: string; archived: boolean }) {
  if (!found.archived) return;
  const message = `That email address belongs to ${found.name}, who is archived. Unarchive them from their profile first.`;
  throw new HiringInputError("person_archived", message, { email: message });
}

export type AddedCandidate = {
  applicationId: string;
  roleId: string;
  personId: string;
  setupVersionId: string;
  stageId: string;
  origin: ApplicationOrigin;
  samePerson: boolean;
  /** Q4: the person was archived and the new (public) application un-archived them. */
  unarchived: boolean;
};

/** What an import sets on the new application beyond a hand add (E02-REQ-36, 62, 65, AD-21). */
export type ImportedFields = {
  /** A stage of the current setup version; the first stage when absent. */
  stageId?: string;
  rating?: ApplicationRating | null;
  /** The outcome with its reason and decision date (AD-21: the row's date, else the import time). */
  outcome?: { value: ApplicationOutcome; reason: string; decidedAt: Date } | null;
};

/**
 * E02-REQ-07, 10..13, 40, 47: adds an applicant to a role in the current setup
 * version's first stage. Null when the role is unknown. An email that matches
 * an existing person links to them only with `allowSamePerson` (the dialog
 * showed the notice first); an email already in this role is refused with the
 * existing application's id in `details`. An import (origin `imported`) may
 * also go into Filled and Closed roles and sets `imported` fields on insert;
 * it writes only the `imported` history entry, never a backdated one (AD-21).
 */
export async function addCandidateTx(
  tx: Tx,
  roleId: string,
  input: CandidateInput,
  opts: { origin: ApplicationOrigin; actorUserId: string | null; allowSamePerson: boolean; imported?: ImportedFields },
): Promise<AddedCandidate | null> {
  const role = await lockAcceptingRole(tx, roleId, opts.origin);
  if (!role) return null;
  const now = new Date();

  let personId: string;
  let unarchivedByApplication = false;
  const existing = input.email ? await personByEmail(tx, input.email, { lock: true }) : null;
  if (existing) {
    const [inRole] = await tx
      .select({ id: schema.application.id })
      .from(schema.application)
      .where(and(eq(schema.application.roleId, roleId), eq(schema.application.personId, existing.id)));
    if (inRole) {
      throw new HiringInputError(
        "duplicate_application",
        `${existing.name} already has an application for ${role.title}.`,
        undefined,
        { applicationId: inRole.id, roleId },
      );
    }
    if (opts.origin !== "applied") refuseArchived(existing);
    // Q4 (hiring manager's HQ, 2026-12-15): a new application from an archived person un-archives them, so staff
    // see it; each of their applications records why.
    if (existing.archived) {
      await tx.update(person).set({ archivedAt: null, archivedBy: null, updatedAt: now }).where(eq(person.id, existing.id));
      const theirs = await tx.select({ id: schema.application.id }).from(schema.application).where(eq(schema.application.personId, existing.id));
      for (const a of theirs) {
        await appendHistoryTx(tx, { applicationId: a.id, actorUserId: null, kind: "unarchived", toValue: UNARCHIVED_BY_NEW_APPLICATION });
      }
      unarchivedByApplication = true;
    }
    if (!opts.allowSamePerson) {
      throw new HiringInputError(
        "same_person_unconfirmed",
        `That email address belongs to ${existing.name}. Check the details and add again.`,
        { email: `That email address belongs to ${existing.name}.` },
      );
    }
    personId = existing.id;
  } else {
    personId = uuidv7();
    await tx.insert(person).values({
      id: personId,
      name: input.name,
      email: input.email,
      phone: input.phone,
      createdAt: now,
      updatedAt: now,
    });
  }

  const version = await currentVersionTx(tx, roleId);
  const imported = opts.imported ?? {};
  if (imported.stageId && !version.definition.stages.some((s) => s.id === imported.stageId)) {
    throw new HiringInputError("stages_changed", "The role's stages changed. Go back and match the stages again.");
  }
  const stageId = imported.stageId ?? version.definition.stages[0].id;
  const applicationId = uuidv7();
  await tx.insert(schema.application).values({
    id: applicationId,
    roleId,
    personId,
    setupVersionId: version.id,
    stageId,
    origin: opts.origin,
    source: input.source,
    rating: imported.rating ?? null,
    outcome: imported.outcome?.value ?? null,
    outcomeReason: imported.outcome?.reason ?? null,
    decidedAt: imported.outcome?.decidedAt ?? null,
    createdBy: opts.actorUserId,
    createdAt: now,
    updatedAt: now,
  });
  await appendHistoryTx(tx, {
    applicationId,
    actorUserId: opts.actorUserId,
    kind: opts.origin === "imported" ? "imported" : opts.origin === "applied" ? "applied" : "added",
    toValue: stageId,
  });
  return { applicationId, roleId, personId, setupVersionId: version.id, stageId, origin: opts.origin, samePerson: Boolean(existing), unarchived: unarchivedByApplication };
}

export type ApplicantUpdate =
  | { changed: true; applicationId: string; personId: string; fields: string[] }
  | { changed: false; applicationId: string; personId: string };

/**
 * E02-REQ-51, 52: edits the applicant's name, email address and phone (shared
 * by all their applications) and this application's source. Refuses an email
 * address that belongs to another person, naming them. Null when unknown.
 */
export async function updateApplicantTx(tx: Tx, applicationId: string, input: CandidateInput): Promise<ApplicantUpdate | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [app] = await tx
    .select({ id: schema.application.id, personId: schema.application.personId, source: schema.application.source })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId))
    .for("update");
  if (!app) return null;
  const [before] = await tx.select().from(person).where(eq(person.id, app.personId)).for("update");

  if (input.email && input.email !== before.email) {
    const [other] = await tx
      .select({ id: person.id, name: person.name })
      .from(person)
      .where(and(eq(sql`lower(${person.email})`, input.email), ne(person.id, before.id)))
      .limit(1);
    if (other) {
      const [newest] = await tx
        .select({ id: schema.application.id, roleId: schema.application.roleId })
        .from(schema.application)
        .where(eq(schema.application.personId, other.id))
        .orderBy(desc(schema.application.createdAt))
        .limit(1);
      const message = `This email address belongs to ${other.name}.`;
      throw new HiringInputError(
        "email_taken",
        message,
        { email: message },
        newest
          ? { personId: other.id, name: other.name, applicationId: newest.id, roleId: newest.roleId }
          : { personId: other.id, name: other.name },
      );
    }
  }

  const fields: string[] = [];
  if (before.name !== input.name) fields.push("name");
  if (before.email !== input.email) fields.push("email");
  if (before.phone !== input.phone) fields.push("phone");
  if (app.source !== input.source) fields.push("source");
  if (fields.length === 0) return { changed: false, applicationId, personId: before.id };

  const now = new Date();
  if (fields.some((f) => f !== "source")) {
    await tx
      .update(person)
      // Story 15.1: a staff edit of the full name leaves no first/last name from the public form behind that disagrees with it.
      .set({ name: input.name, email: input.email, phone: input.phone, ...(before.name !== input.name ? { firstName: null, lastName: null } : {}), updatedAt: now })
      .where(eq(person.id, before.id));
  }
  if (fields.includes("source")) {
    await tx.update(schema.application).set({ source: input.source, updatedAt: now }).where(eq(schema.application.id, applicationId));
  }
  return { changed: true, applicationId, personId: before.id, fields };
}

/** The person this application belongs to, or null (for refusal records and email conflicts). */
export async function personOfApplicationTx(tx: Tx, applicationId: string): Promise<string | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [row] = await tx
    .select({ personId: schema.application.personId })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId));
  return row?.personId ?? null;
}

/**
 * E02-UX-20..26: every application in the role, open or ended, with its stage
 * label. Archived people's applications are left out (E06-REQ-28); with
 * `archived`, only theirs are listed (the Archived filter, E06-REQ-29).
 */
export async function listApplicationsTx(tx: Tx, roleId: string, opts: { archived?: boolean } = {}): Promise<ApplicationListItem[]> {
  if (!roleIdSchema.safeParse(roleId).success) return [];
  return (await listApplicationsByRoleTx(tx, [roleId], opts)).get(roleId) ?? [];
}

/**
 * `listApplicationsTx` for several roles in two queries, by role id (every listed role has an entry, maybe empty).
 * Needs you reads all its roles this way: each query is a round trip to the database.
 */
export async function listApplicationsByRoleTx(
  tx: Tx,
  roleIds: readonly string[],
  opts: { archived?: boolean } = {},
): Promise<Map<string, ApplicationListItem[]>> {
  const found = await applicationRowsTx(tx, roleIds, opts.archived ? "archived" : "current");
  return new Map([...found].map(([roleId, rows]) => [roleId, rows.map((r) => r.item)]));
}

/** One role's current applications and, when asked for, its archived ones, read together (two queries in all). */
export async function listApplicationsWithArchivedTx(
  tx: Tx,
  roleId: string,
  opts: { archived: boolean },
): Promise<{ applications: ApplicationListItem[]; archivedApplications: ApplicationListItem[]; versionStages: VersionStages }> {
  const versionStages: VersionStages = {};
  const rows = (await applicationRowsTx(tx, [roleId], opts.archived ? "both" : "current", versionStages)).get(roleId) ?? [];
  return { applications: rows.filter((r) => !r.archived).map((r) => r.item), archivedApplications: rows.filter((r) => r.archived).map((r) => r.item), versionStages };
}

async function applicationRowsTx(
  tx: Tx,
  roleIds: readonly string[],
  which: "current" | "archived" | "both",
  /** Filled with every setup version's stages, when the caller wants them. */
  versionStages?: VersionStages,
): Promise<Map<string, { item: ApplicationListItem; archived: boolean }[]>> {
  const ids = roleIds.filter((id) => roleIdSchema.safeParse(id).success);
  const result = new Map<string, { item: ApplicationListItem; archived: boolean }[]>(ids.map((id) => [id, []]));
  const versions = await versionsOf(tx, ids);
  if (versions.size === 0) return result;
  if (versionStages) for (const v of versions.values()) versionStages[v.version] = v.definition.stages.map((s) => ({ id: s.id, name: s.name }));
  const currentOf = currentByRole(versions);
  const rows = await tx
    .select({
      id: schema.application.id,
      roleId: schema.application.roleId,
      personId: person.id,
      name: person.name,
      email: person.email,
      setupVersionId: schema.application.setupVersionId,
      stageId: schema.application.stageId,
      origin: schema.application.origin,
      source: schema.application.source,
      outcome: schema.application.outcome,
      rating: schema.application.rating,
      createdAt: schema.application.createdAt,
      firstOpenedAt: schema.application.firstOpenedAt,
      archivedAt: person.archivedAt,
    })
    .from(schema.application)
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(
      and(
        inArray(schema.application.roleId, [...currentOf.keys()]),
        which === "both" ? undefined : which === "archived" ? isNotNull(person.archivedAt) : isNull(person.archivedAt),
      ),
    )
    .orderBy(asc(schema.application.createdAt), asc(schema.application.id));
  const positions = new Map([...currentOf].map(([roleId, current]) => [roleId, new Map(current.definition.stages.map((s, i) => [s.id, i]))]));
  for (const r of rows) {
    const current = currentOf.get(r.roleId)!;
    const own = versions.get(r.setupVersionId)!;
    const ownIndex = own.definition.stages.findIndex((s) => s.id === r.stageId);
    result.get(r.roleId)!.push({ archived: r.archivedAt !== null, item: {
      id: r.id,
      personId: r.personId,
      name: r.name,
      hasEmail: Boolean(r.email),
      stage: stageLabel(r.stageId, own, current),
      stageOrder: positions.get(r.roleId)!.get(r.stageId) ?? 1000 + own.version * 100 + Math.max(ownIndex, 0),
      setupVersion: own.version,
      origin: r.origin,
      source: r.source,
      outcome: r.outcome,
      rating: r.rating,
      createdAt: r.createdAt,
      firstOpenedAt: r.firstOpenedAt,
    } });
  }
  return result;
}

/**
 * Story 9.1 (E09-REQ-02): records the first time a staff user opens an
 * application's profile. Only the first call changes anything; true when this
 * call was the first.
 */
export async function markFirstOpenedTx(tx: Tx, applicationId: string, userId: string): Promise<boolean> {
  const rows = await tx
    .update(schema.application)
    .set({ firstOpenedAt: sql`now()`, firstOpenedBy: userId })
    .where(and(eq(schema.application.id, applicationId), isNull(schema.application.firstOpenedAt)))
    .returning({ id: schema.application.id });
  return rows.length > 0;
}

/** Story 15.1: a stored mailing address as display lines ("City, ST 12345" last), or null when there is none. */
export function addressLines(a: {
  addressLine1: string | null;
  addressLine2: string | null;
  addressCity: string | null;
  addressState: string | null;
  addressPostalCode: string | null;
}): string[] | null {
  if (!a.addressLine1 && !a.addressCity && !a.addressPostalCode) return null;
  const place = [a.addressCity, [a.addressState, a.addressPostalCode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [a.addressLine1, a.addressLine2, place].filter((line): line is string => Boolean(line));
}

/** E02-UX-31..37: one application with its applicant, role, stage and the person's other applications. */
export async function getApplicationTx(tx: Tx, applicationId: string, roleId?: string): Promise<ApplicationDetail | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  if (roleId !== undefined && !roleIdSchema.safeParse(roleId).success) return null;
  const [app] = await tx
    .select({
      id: schema.application.id,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      roleStatus: schema.role.status,
      personId: person.id,
      name: person.name,
      email: person.email,
      phone: person.phone,
      setupVersionId: schema.application.setupVersionId,
      stageId: schema.application.stageId,
      origin: schema.application.origin,
      source: schema.application.source,
      outcome: schema.application.outcome,
      outcomeReason: schema.application.outcomeReason,
      decidedAt: schema.application.decidedAt,
      rating: schema.application.rating,
      createdAt: schema.application.createdAt,
      contactPhone: schema.application.contactPhone,
      addressLine1: schema.application.addressLine1,
      addressLine2: schema.application.addressLine2,
      addressCity: schema.application.addressCity,
      addressState: schema.application.addressState,
      addressPostalCode: schema.application.addressPostalCode,
    })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(
      roleId === undefined
        ? eq(schema.application.id, applicationId)
        : and(eq(schema.application.id, applicationId), eq(schema.application.roleId, roleId)),
    );
  if (!app) return null;

  const others = await tx
    .select({
      id: schema.application.id,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      setupVersionId: schema.application.setupVersionId,
      stageId: schema.application.stageId,
      outcome: schema.application.outcome,
      createdAt: schema.application.createdAt,
    })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(and(eq(schema.application.personId, app.personId), ne(schema.application.id, app.id)))
    .orderBy(desc(schema.application.createdAt));

  const versions = await versionsOf(tx, [app.roleId, ...others.map((o) => o.roleId)]);
  const current = currentByRole(versions);
  const label = (roleId: string, setupVersionId: string, stageId: string) =>
    stageLabel(stageId, versions.get(setupVersionId)!, current.get(roleId)!);

  return {
    id: app.id,
    role: { id: app.roleId, title: app.roleTitle, status: app.roleStatus },
    person: { id: app.personId, name: app.name, email: app.email, phone: app.phone },
    address: addressLines(app),
    contactPhone: app.contactPhone,
    source: app.source,
    origin: app.origin,
    outcome: app.outcome,
    outcomeReason: app.outcomeReason,
    decidedAt: app.decidedAt,
    rating: app.rating,
    stage: label(app.roleId, app.setupVersionId, app.stageId),
    setupVersion: versions.get(app.setupVersionId)!.version,
    currentSetupVersion: current.get(app.roleId)!.version,
    // Story 9.6: the suggested template of a stage is the role's current one (a suggestion added after this application
    // arrived still applies); a stage no longer in the current version keeps the suggestion of its own.
    ownStages: versions.get(app.setupVersionId)!.definition.stages.map((s) => {
      const now = current.get(app.roleId)!.definition.stages.find((c) => c.id === s.id);
      const { suggestedTemplateId: own, ...rest } = s;
      const suggested = now ? now.suggestedTemplateId : own;
      return suggested ? { ...rest, suggestedTemplateId: suggested } : rest;
    }),
    createdAt: app.createdAt,
    otherApplications: others.map((o) => ({
      id: o.id,
      roleId: o.roleId,
      roleTitle: o.roleTitle,
      stage: label(o.roleId, o.setupVersionId, o.stageId),
      outcome: o.outcome,
      createdAt: o.createdAt,
    })),
  };
}
