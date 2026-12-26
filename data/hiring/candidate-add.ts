// Adds a candidate to a role, linking to the person who already has that email address.

import { and, desc, eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { churchDate } from "@/data/core/church-date";
import { person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { HiringInputError } from "./errors";
import {
  acceptsCandidates,
  acceptsImport,
  isListed,
  roleStatusLabel,
  type ApplicationOrigin,
  type ApplicationOutcome,
  type ApplicationRating,
} from "./model";
import { currentVersionTx, roleIdSchema } from "./roles";
import * as schema from "./schema";
import { appendHistoryTx } from "./history";
import type { CandidateInput } from "./candidates";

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
