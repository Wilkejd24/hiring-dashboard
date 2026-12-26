// Reads one application with its applicant, stage, address and the person's other applications.

import { and, desc, eq, ne } from "drizzle-orm";
import { person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import {
  type ApplicationOrigin,
  type ApplicationOutcome,
  type ApplicationRating,
  type RoleStatus,
} from "./model";
import { roleIdSchema } from "./roles";
import * as schema from "./schema";
import { stageLabel, type Stage, type StageLabel } from "./setup-definition";
import { applicationIdSchema } from "./candidates";
import { versionsOf, currentByRole, ofRole } from "./role-versions";

/** What the profile shows for one other application of the same person (E02-REQ-14). */
export type OtherApplication = {
  id: string;
  roleId: string;
  roleTitle: string;
  stage: StageLabel;
  outcome: ApplicationOutcome | null;
  createdAt: Date;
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
  /** The role's current stages, for the Move menu (E02-UX-65; AD-5 as amended: stages belong to the role). */
  roleStages: Stage[];
  createdAt: Date;
  otherApplications: OtherApplication[];
};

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
  const versionsFor = ofRole(versions);
  const label = (roleId: string, stageId: string) => stageLabel(stageId, versionsFor(roleId));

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
    stage: label(app.roleId, app.stageId),
    setupVersion: versions.get(app.setupVersionId)!.version,
    currentSetupVersion: current.get(app.roleId)!.version,
    roleStages: current.get(app.roleId)!.definition.stages,
    createdAt: app.createdAt,
    otherApplications: others.map((o) => ({
      id: o.id,
      roleId: o.roleId,
      roleTitle: o.roleTitle,
      stage: label(o.roleId, o.stageId),
      outcome: o.outcome,
      createdAt: o.createdAt,
    })),
  };
}
