import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { churchDate } from "@/src/core/church-date";
import { user } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { CARD_PHOTO_KEYS, type CardPhotoKey } from "./card-photos";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import {
  canChangeRoleStatus,
  needsAttachmentCount,
  EMPLOYMENT_TYPES,
  LISTING_FIELD_MAX_LENGTH,
  LISTING_HOOK_MAX_LENGTH,
  PAY_UNITS,
  PUBLIC_DESCRIPTION_MAX_LENGTH,
  roleStatusLabel,
  roleStatuses,
  type EmploymentType,
  type PayUnit,
  type RoleStatus,
} from "./model";
import { notArchivedSql } from "./archive";
import { stageInUseMessage, stageRemovedReason } from "./stage-removal";
import * as schema from "./schema";
import { revokeRoleLinksTx } from "./share-links";
import { defaultSetupDefinition, normalizeDefinition, sameDefinition, sameStages, setupDefinitionSchema, type SetupDefinition } from "./setup-definition";

/**
 * Role operations (E02-REQ-01..09, 41, 46). Each takes an open transaction and
 * checks no permission: callers reach them through `src/access/roles.ts`.
 * The Hiring module never imports the data access layer.
 */

export { HiringInputError };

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
};

/** `notOpenedCount` (story 9.1, E09-REQ-03): active applications no staff user has opened yet. */
export type RoleListItem = RoleSummary & { activeCount: number; notOpenedCount: number; stageCounts: RoleStageCount[] };
export type RoleStageCount = { stageId: string; name: string; count: number };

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

export const roleDetailsSchema = z.object({
  title: z
    .string({ error: "Enter a title." })
    .trim()
    .min(1, { error: "Enter a title." })
    .max(120, { error: "Keep the title under 120 characters." }),
  worksWithMinors: z.boolean().default(false),
});
export type RoleDetailsInput = z.infer<typeof roleDetailsSchema>;

const LISTING_MESSAGE = `Keep it under ${LISTING_FIELD_MAX_LENGTH} characters.`;

/** A listing text field: one line, trimmed, blank is null (E11-REQ-05). */
const listingText = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() || null : v),
  z
    .string()
    .max(LISTING_FIELD_MAX_LENGTH, { error: LISTING_MESSAGE })
    // No control or direction-override characters: the text is shown on a public page.
    .regex(/^[^\p{Cc}\p{Cf}]*$/u, { error: "Use letters, numbers and punctuation only." })
    .nullable(),
);

const AMOUNT_MESSAGE = "Enter an amount above $0.";
const PAY_MAX_MESSAGE = "The top of the range can't be below the bottom.";
const PAY_UNIT_MESSAGE = "Choose per hour, week, month or year.";
const APPLY_BY_MESSAGE = "Choose today or a later date.";
/** `numeric(10,2)` holds up to 99,999,999.99. */
const PAY_AMOUNT_LIMIT = 99_999_999.99;

/** E13-REQ-20: a pay amount in dollars (an optional `$` and thousands commas are fine); blank is null. */
const payAmount = z.preprocess(
  (v) => {
    if (typeof v !== "string") return v;
    const text = v.trim().replace(/^\$\s*/, "").replace(/,/g, "");
    if (text === "") return null;
    return /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : Number.NaN;
  },
  z.number({ error: AMOUNT_MESSAGE }).gt(0, { error: AMOUNT_MESSAGE }).max(PAY_AMOUNT_LIMIT, { error: AMOUNT_MESSAGE }).nullable(),
);

/** E13-REQ-20: a real calendar date as `YYYY-MM-DD`; blank is null. */
const calendarDate = z.preprocess(
  (v) => (typeof v === "string" ? v.trim() || null : v),
  z
    .string({ error: APPLY_BY_MESSAGE })
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: APPLY_BY_MESSAGE })
    .refine((d) => new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d, { error: APPLY_BY_MESSAGE })
    .nullable(),
);

const DESCRIPTION_MESSAGE = `Keep the description under ${PUBLIC_DESCRIPTION_MAX_LENGTH.toLocaleString("en-US")} characters.`;

/** E04-REQ-01: the role's public fields (line breaks kept as \n; blank is null), edited on the Setup tab's "Online applications" card. */
export const rolePublicSchema = z
  .object({
    publicDescription: z.preprocess(
      (v) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim() || null : (v ?? null)),
      z.string().max(PUBLIC_DESCRIPTION_MAX_LENGTH, { error: DESCRIPTION_MESSAGE }).nullable(),
    ),
    takesApplications: z.boolean().default(false),
    department: listingText.optional(),
    location: listingText.optional(),
    employmentType: z.preprocess(
      (v) => (typeof v === "string" ? v.trim() || null : v),
      z.enum(EMPLOYMENT_TYPES.map((t) => t.value) as [EmploymentType, ...EmploymentType[]], { error: "Choose one of the listed types." }).nullable(),
    ).optional(),
    listingHook: z.preprocess(
      (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() || null : v),
      z
        .string()
        .max(LISTING_HOOK_MAX_LENGTH, { error: `Keep the hook to ${LISTING_HOOK_MAX_LENGTH} characters or fewer.` })
        .regex(/^[^\p{Cc}\p{Cf}]*$/u, { error: "Use letters, numbers and punctuation only." })
        .nullable(),
    ).optional(),
    cardPhoto: z.preprocess(
      (v) => (typeof v === "string" ? v.trim() || null : v),
      z.enum(CARD_PHOTO_KEYS, { error: "Choose one of the listed photos." }).nullable(),
    ).optional(),
    applyBy: calendarDate.optional(),
    payMin: payAmount.optional(),
    payMax: payAmount.optional(),
    payUnit: z.preprocess(
      (v) => (typeof v === "string" ? v.trim() || null : v),
      z.enum(PAY_UNITS.map((u) => u.value) as [PayUnit, ...PayUnit[]], { error: PAY_UNIT_MESSAGE }).nullable(),
    ).optional(),
  })
  .superRefine((v, ctx) => {
    // The three pay fields are one group: any of them given means the group is replaced (a left-out one is blank).
    if (v.payMin !== undefined || v.payMax !== undefined || v.payUnit !== undefined) {
      const min = v.payMin ?? null;
      const max = v.payMax ?? null;
      const unit = v.payUnit ?? null;
      if (min === null && (max !== null || unit !== null)) ctx.addIssue({ code: "custom", path: ["payMin"], message: AMOUNT_MESSAGE });
      if (min !== null && unit === null) ctx.addIssue({ code: "custom", path: ["payUnit"], message: PAY_UNIT_MESSAGE });
      if (min !== null && max !== null && max < min) ctx.addIssue({ code: "custom", path: ["payMax"], message: PAY_MAX_MESSAGE });
    }
    if (v.takesApplications && !v.publicDescription) {
      ctx.addIssue({
        code: "custom",
        path: ["publicDescription"],
        message: "Write the public description before taking applications online.",
      });
    }
  });
export type RolePublicInput = z.infer<typeof rolePublicSchema>;

const COUNT_MESSAGE = "Enter a whole number, 0 or more.";

export const CLOSE_OUT_REASON_MAX_LENGTH = 500;

export const roleStatusChangeSchema = z.object({
  to: z.enum(roleStatuses, { error: "Choose a status." }),
  /** E02-REQ-49: the one reason every open application is declined with at Filled or Closed. */
  declineReason: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || undefined : (v ?? undefined)),
    z.string().max(CLOSE_OUT_REASON_MAX_LENGTH, { error: "Keep the reason under 500 characters." }).optional(),
  ),
  attachmentCount: z.preprocess(
    (v) => {
      if (v === null || v === undefined) return undefined;
      if (typeof v !== "string") return v;
      const text = v.trim();
      if (text === "") return undefined;
      // Only plain digits: Number() would also take "0x10" or "1e2".
      return /^\d+$/.test(text) ? Number(text) : Number.NaN;
    },
    z.number({ error: COUNT_MESSAGE }).int({ error: COUNT_MESSAGE }).min(0, { error: COUNT_MESSAGE }).max(100_000, { error: COUNT_MESSAGE }).optional(),
  ),
});
export type RoleStatusChangeInput = z.infer<typeof roleStatusChangeSchema>;

const v1 = alias(schema.roleSetupVersion, "v1");

const summaryColumns = {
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
};

function roleWithOpened(tx: Tx) {
  return tx
    .select(summaryColumns)
    .from(schema.role)
    .leftJoin(v1, and(eq(v1.roleId, schema.role.id), eq(v1.version, 1)));
}

async function lockRole(tx: Tx, roleId: string) {
  if (!roleIdSchema.safeParse(roleId).success) return null;
  const [found] = await tx.select().from(schema.role).where(eq(schema.role.id, roleId)).for("update");
  return found ?? null;
}

async function summary(tx: Tx, roleId: string): Promise<RoleSummary> {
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

export type RoleUpdate =
  | { changed: true; role: RoleSummary; fields: string[] }
  | { changed: false; role: RoleSummary };

const FILLED_MESSAGE = "A filled role can't be changed.";

/** Role details: title and flags, at any status except Filled. No new setup version. */
export async function updateRoleTx(tx: Tx, roleId: string, input: RoleDetailsInput): Promise<RoleUpdate | null> {
  const before = await lockRole(tx, roleId);
  if (!before) return null;
  if (before.status === "filled") throw new HiringInputError("role_filled", FILLED_MESSAGE);
  const fields = (["title", "worksWithMinors"] as const).filter((k) => before[k] !== input[k]);
  if (fields.length === 0) return { changed: false, role: await summary(tx, roleId) };
  await tx
    .update(schema.role)
    .set({ title: input.title, worksWithMinors: input.worksWithMinors, updatedAt: new Date() })
    .where(eq(schema.role.id, roleId));
  return { changed: true, role: await summary(tx, roleId), fields: [...fields] };
}

/**
 * E04-REQ-01: the role's public description and "Take applications online",
 * at any status except Filled. No new setup version. Null when unknown.
 */
export async function updateRolePublicTx(tx: Tx, roleId: string, input: RolePublicInput): Promise<RoleUpdate | null> {
  const before = await lockRole(tx, roleId);
  if (!before) return null;
  if (before.status === "filled") throw new HiringInputError("role_filled", FILLED_MESSAGE);
  const fields: string[] = (["publicDescription", "takesApplications", "department", "location", "employmentType", "listingHook", "cardPhoto", "applyBy"] as const).filter(
    (k) => input[k] !== undefined && before[k] !== input[k],
  );
  // E13-REQ-20: the date must be today or later (church time) only when it changes, so an unrelated save on a role whose date has passed still works.
  if (input.applyBy && input.applyBy !== before.applyBy && input.applyBy < churchDate(new Date())) {
    throw new HiringInputError("invalid_apply_by", APPLY_BY_MESSAGE, { applyBy: APPLY_BY_MESSAGE });
  }
  const payGiven = input.payMin !== undefined || input.payMax !== undefined || input.payUnit !== undefined;
  const pay = { payMin: input.payMin ?? null, payMax: input.payMax ?? null, payUnit: input.payUnit ?? null };
  // E13-REQ-24: the four pay columns are audited as one field, `pay`.
  if (payGiven && (before.payMin !== pay.payMin || before.payMax !== pay.payMax || before.payUnit !== pay.payUnit)) fields.push("pay");
  if (fields.length === 0) return { changed: false, role: await summary(tx, roleId) };
  await tx
    .update(schema.role)
    .set({
      publicDescription: input.publicDescription,
      takesApplications: input.takesApplications,
      // A caller that leaves a listing field out keeps its saved value (E11-REQ-05).
      ...(input.department !== undefined && { department: input.department }),
      ...(input.location !== undefined && { location: input.location }),
      ...(input.employmentType !== undefined && { employmentType: input.employmentType }),
      ...(input.listingHook !== undefined && { listingHook: input.listingHook }),
      ...(input.cardPhoto !== undefined && { cardPhoto: input.cardPhoto }),
      ...(input.applyBy !== undefined && { applyBy: input.applyBy }),
      ...(payGiven && pay),
      updatedAt: new Date(),
    })
    .where(eq(schema.role.id, roleId));
  return { changed: true, role: await summary(tx, roleId), fields };
}

/** E11-REQ-05: department and location values already used on other roles, for the setup form's suggestions. */
export async function listingSuggestionsTx(tx: Tx): Promise<{ departments: string[]; locations: string[] }> {
  const rows = await tx
    .select({ department: schema.role.department, location: schema.role.location })
    .from(schema.role);
  const unique = (values: (string | null)[]) =>
    [...new Set(values.filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b));
  return { departments: unique(rows.map((r) => r.department)), locations: unique(rows.map((r) => r.location)) };
}

export const STALE_SETUP_MESSAGE = "Someone else changed this role's setup. Reload to see their changes.";

export type StagesSave = {
  changed: boolean;
  version: { id: string; version: number };
  previousVersion: number;
  stageCount: number;
  /** Stage ids whose suggested message named a retired or unknown template and was dropped by this save (story 9.6). */
  droppedSuggestions?: string[];
  /** People moved out of removed stages by this save. */
  moved: StageRemovalMove[];
};

/** Where the people in a removed stage go, and how many the person who chose that saw there. */
export type StageRemovals = Record<string, { toStageId?: string; expected?: number }>;
export type StageRemovalMove = { applicationId: string; fromStageId: string; toStageId: string };

/** What a setup save did (AD-5, AD-E4-6): the version saved into or created, and the definition now current. */
export type SetupSave = {
  changed: boolean;
  version: { id: string; version: number };
  previousVersion: number;
  definition: SetupDefinition;
  moved: StageRemovalMove[];
};

/**
 * AD-5, AD-13, AD-E4-6: saves the role's setup definition built by `merge`
 * from the current version, so each editor (stages, steps) changes only its
 * own keys and never drops the other's. Draft: edits the unlocked version 1
 * in place. Past Draft: inserts version n+1, already locked; applications
 * keep their own version for steps and form questions, and use the newest
 * stages. A deep-equal definition changes nothing. A removed stage that holds
 * open applications (archived ones too) needs `removals` to say where they go:
 * they are moved in this transaction, each with a history entry. The role lock
 * keeps anyone from being moved or added into it meanwhile.
 * With `expectedVersion` (the version the editor loaded), refuses
 * `stale_setup` when that is no longer the current version. Null when the
 * role is unknown.
 */
export async function saveSetupTx(
  tx: Tx,
  roleId: string,
  actorUserId: string,
  merge: (current: SetupDefinition) => SetupDefinition,
  opts: { expectedVersion?: number; removals?: StageRemovals } = {},
): Promise<SetupSave | null> {
  const role = await lockRole(tx, roleId);
  if (!role) return null;
  if (role.status === "filled") throw new HiringInputError("role_filled", FILLED_MESSAGE);
  const current = await currentVersionTx(tx, roleId, { lock: true });
  if (opts.expectedVersion !== undefined && opts.expectedVersion !== current.version) {
    throw new HiringInputError("stale_setup", STALE_SETUP_MESSAGE);
  }
  const parsed = normalizeDefinition(setupDefinitionSchema.parse(merge(current.definition)));
  const moved: StageRemovalMove[] = [];
  const base = { previousVersion: current.version, definition: parsed, moved };
  if (sameDefinition(current.definition, parsed)) {
    return { changed: false, version: { id: current.id, version: current.version }, ...base, definition: current.definition };
  }

  const kept = new Set(parsed.stages.map((s) => s.id));
  for (const stage of current.definition.stages.filter((s) => !kept.has(s.id))) {
    const inIt = await tx
      .select({ id: schema.application.id, archived: sql<boolean>`not ${notArchivedSql}` })
      .from(schema.application)
      .where(and(eq(schema.application.roleId, roleId), eq(schema.application.stageId, stage.id), isNull(schema.application.outcome)))
      .orderBy(asc(schema.application.createdAt), asc(schema.application.id))
      .for("update", { of: schema.application });
    const removal = opts.removals?.[stage.id];
    const count = inIt.length;
    const archived = inIt.filter((a) => a.archived).length;
    const details = { stageId: stage.id, count: String(count), archived: String(archived) };
    if (removal?.expected !== undefined && removal.expected !== count) {
      const are = count === 1 ? "1 person is" : `${count} people are`;
      throw new HiringInputError("stage_count_changed", `${are} in "${stage.name}" now. Nothing was changed. Check and try again.`, undefined, details);
    }
    if (count === 0) continue;
    const to = removal?.toStageId;
    if (!to) throw new HiringInputError("stage_in_use", stageInUseMessage(stage.name, count, archived), undefined, details);
    if (!kept.has(to)) throw new HiringInputError("stale_setup", "The stage you chose was removed. Nothing was changed. Choose again.");
    for (const a of inIt) {
      await tx.update(schema.application).set({ stageId: to, updatedAt: new Date() }).where(eq(schema.application.id, a.id));
      await appendHistoryTx(tx, { applicationId: a.id, actorUserId, kind: "stage_changed", fromValue: stage.id, toValue: to, reason: stageRemovedReason(stage.name) });
      moved.push({ applicationId: a.id, fromStageId: stage.id, toStageId: to });
    }
  }

  if (role.status === "draft" && current.lockedAt === null) {
    await tx.update(schema.roleSetupVersion).set({ definition: parsed }).where(eq(schema.roleSetupVersion.id, current.id));
    return { changed: true, version: { id: current.id, version: current.version }, ...base };
  }

  const id = uuidv7();
  const now = new Date();
  await tx.insert(schema.roleSetupVersion).values({
    id,
    roleId,
    version: current.version + 1,
    definition: parsed,
    lockedAt: now,
    createdBy: actorUserId,
    createdAt: now,
  });
  await tx.update(schema.role).set({ updatedAt: now }).where(eq(schema.role.id, roleId));
  return { changed: true, version: { id, version: current.version + 1 }, ...base };
}

export const STALE_STAGES_MESSAGE = "Someone else changed this role's stages. Reload to see their changes.";

/**
 * E02-REQ-05, 08, 09: saves a role's whole stage list (the Setup editor). Only
 * `stages` is taken from the posted definition: the steps and form questions
 * come from the current version (AD-E4-6). With `loaded` (the stages the editor
 * started from), refuses when they have changed since. See `saveSetupTx`.
 */
export async function saveStagesTx(
  tx: Tx,
  roleId: string,
  actorUserId: string,
  definition: SetupDefinition,
  opts: { loaded?: SetupDefinition["stages"]; removals?: StageRemovals } = {},
): Promise<StagesSave | null> {
  const stages = setupDefinitionSchema.parse(definition).stages;
  const save = await saveSetupTx(
    tx,
    roleId,
    actorUserId,
    (current) => {
      if (opts.loaded && !sameStages(current, { ...current, stages: opts.loaded })) throw new HiringInputError("stale_setup", STALE_STAGES_MESSAGE);
      return { ...current, stages };
    },
    { removals: opts.removals },
  );
  if (!save) return null;
  return { changed: save.changed, version: save.version, previousVersion: save.previousVersion, stageCount: save.definition.stages.length, moved: save.moved };
}

export type RoleStatusChange = {
  role: RoleSummary;
  from: RoleStatus;
  to: RoleStatus;
  /** The open applications declined at close-out (E02-REQ-49); empty otherwise. */
  declinedApplicationIds: string[];
  /** E03-REQ-20: share links revoked because the role became Filled or Closed. */
  revokedShareLinkIds: string[];
};

const DECLINE_REASON_MESSAGE = "Enter the reason the open applications are declined with.";

/**
 * E02-REQ-03, 06, 41, 46, 49: moves a role along the status diagram. Draft →
 * Open locks version 1. Filled and Closed need the emailed-attachment count and,
 * when applications are still open, one decline reason: every open application
 * becomes Declined with it (history per application; Hired ones untouched) and
 * the role records who closed it and when. Leaving Closed clears all of that.
 * E03-REQ-20: Filled and Closed also revoke every Active share link of the
 * role (`role_ended`, one `share_link.revoked` event each) in this transaction.
 */
export async function changeRoleStatusTx(
  tx: Tx,
  roleId: string,
  to: RoleStatus,
  opts: { attachmentCount?: number; declineReason?: string; actorUserId?: string | null } = {},
): Promise<RoleStatusChange | null> {
  const role = await lockRole(tx, roleId);
  if (!role) return null;
  const from = role.status;
  if (!canChangeRoleStatus(from, to)) {
    throw new HiringInputError(
      "status_not_allowed",
      `A role that is ${roleStatusLabel(from)} can't change to ${roleStatusLabel(to)}.`,
      undefined,
      { from, to },
    );
  }
  const count = opts.attachmentCount;
  if (needsAttachmentCount(to) && (count === undefined || !Number.isInteger(count) || count < 0)) {
    const message = "Enter how many documents were emailed as attachments during this hire (0 if none).";
    throw new HiringInputError("attachment_count_required", message, { attachmentCount: message });
  }
  const closing = needsAttachmentCount(to);
  const open = closing
    ? await tx
        .select({ id: schema.application.id, stageId: schema.application.stageId })
        .from(schema.application)
        .where(and(eq(schema.application.roleId, roleId), isNull(schema.application.outcome)))
        .orderBy(asc(schema.application.createdAt), asc(schema.application.id))
        .for("update")
    : [];
  const reason = opts.declineReason?.trim() || null;
  if (open.length > 0 && !reason) {
    throw new HiringInputError("decline_reason_required", DECLINE_REASON_MESSAGE, { declineReason: DECLINE_REASON_MESSAGE });
  }
  const now = new Date();
  for (const app of open) {
    await tx
      .update(schema.application)
      .set({ outcome: "declined", outcomeReason: reason, decidedAt: now, updatedAt: now })
      .where(eq(schema.application.id, app.id));
    await appendHistoryTx(tx, {
      applicationId: app.id,
      actorUserId: opts.actorUserId ?? null,
      kind: "declined",
      fromValue: app.stageId,
      toValue: "declined",
      reason,
    });
  }
  if (from === "draft") {
    await tx
      .update(schema.roleSetupVersion)
      .set({ lockedAt: now })
      .where(and(eq(schema.roleSetupVersion.roleId, roleId), isNull(schema.roleSetupVersion.lockedAt)));
  }
  await tx
    .update(schema.role)
    .set({
      status: to,
      attachmentCount: closing ? count! : null,
      closedAt: closing ? now : null,
      closedBy: closing ? (opts.actorUserId ?? null) : null,
      closeOutReason: closing ? reason : null,
      closeOutDeclinedCount: closing ? open.length : null,
      updatedAt: now,
    })
    .where(eq(schema.role.id, roleId));
  const revokedShareLinkIds = closing ? await revokeRoleLinksTx(tx, roleId, opts.actorUserId ?? null) : [];
  return { role: await summary(tx, roleId), from, to, declinedApplicationIds: open.map((a) => a.id), revokedShareLinkIds };
}

const STATUS_ORDER = sql`case ${schema.role.status} when 'open' then 0 when 'on_hold' then 1 when 'draft' then 2 when 'filled' then 3 else 4 end`;

/** Story 19.8: each role's id, title and status, for counting. */
export async function listRoleStatesTx(tx: Tx) {
  return tx.select({ id: schema.role.id, title: schema.role.title, status: schema.role.status }).from(schema.role);
}

/**
 * Every role with its active (open) application count: Open, On Hold, Draft,
 * then Filled and Closed. Archived people are not counted (E06-REQ-28).
 */
export async function listRolesTx(tx: Tx): Promise<RoleListItem[]> {
  return tx
    .select({
      ...summaryColumns,
      activeCount: sql<number>`(select count(*)::int from ${schema.application} where ${schema.application.roleId} = ${schema.role.id} and ${schema.application.outcome} is null and ${notArchivedSql})`,
      notOpenedCount: sql<number>`(select count(*)::int from ${schema.application} where ${schema.application.roleId} = ${schema.role.id} and ${schema.application.outcome} is null and ${schema.application.firstOpenedAt} is null and ${notArchivedSql})`,
      // Active candidates per stage, in stage order. A stage takes its name and place from the newest setup version that has it.
      stageCounts: sql<RoleStageCount[]>`(
        select coalesce(json_agg(json_build_object('stageId', c.stage_id, 'name', s.name, 'count', c.n) order by s.position, s.name), '[]'::json)
        from (
          select ${schema.application.stageId} as stage_id, count(*)::int as n from ${schema.application}
          where ${schema.application.roleId} = ${schema.role.id} and ${schema.application.outcome} is null and ${notArchivedSql}
          group by ${schema.application.stageId}
        ) c
        cross join lateral (
          select e.stage->>'name' as name, e.position
          from ${schema.roleSetupVersion} v cross join lateral jsonb_array_elements(v.definition->'stages') with ordinality as e(stage, position)
          where v.role_id = ${schema.role.id} and e.stage->>'id' = c.stage_id::text
          order by v.version desc limit 1
        ) s
      )`,
    })
    .from(schema.role)
    .leftJoin(v1, and(eq(v1.roleId, schema.role.id), eq(v1.version, 1)))
    .orderBy(STATUS_ORDER, asc(schema.role.title), asc(schema.role.id));
}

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

export const DELETE_NOT_DRAFT_MESSAGE = "Only a draft can be deleted. This role is no longer a draft, so close it instead.";
export const DELETE_HAS_CANDIDATES_MESSAGE =
  "This draft has candidates, so it can't be deleted. Remove them first, or open the role and then close it.";
export const DELETE_ON_HOLD_MESSAGE = "This role is under a legal hold, so it can't be deleted.";

/**
 * Deletes a Draft role and the rows that belong to it alone: setup versions,
 * hiring team, job board marks, share links and released role holds. Refuses
 * any other status, an active legal hold, and any application at all: this
 * never deletes applicant data. The role row is locked first, so a role that
 * opened a moment earlier is refused, and a candidate or hold being added at
 * the same time either commits first (and refuses this) or finds no role.
 * Null when the role is unknown.
 */
export async function deleteDraftRoleTx(tx: Tx, roleId: string): Promise<{ status: "draft" } | null> {
  const role = await lockRole(tx, roleId);
  if (!role) return null;
  if (role.status !== "draft") throw new HiringInputError("role_not_draft", DELETE_NOT_DRAFT_MESSAGE);
  const [hold] = await tx
    .select({ id: schema.legalHold.id })
    .from(schema.legalHold)
    .where(and(eq(schema.legalHold.roleId, roleId), isNull(schema.legalHold.releasedAt)))
    .limit(1);
  if (hold) throw new HiringInputError("role_on_hold_legal", DELETE_ON_HOLD_MESSAGE);
  const [candidate] = await tx.select({ id: schema.application.id }).from(schema.application).where(eq(schema.application.roleId, roleId)).limit(1);
  if (candidate) throw new HiringInputError("role_has_candidates", DELETE_HAS_CANDIDATES_MESSAGE);

  // Every foreign key to the role, and to a share link of it. With no applications, share_link_application is empty.
  const links = tx.select({ id: schema.shareLink.id }).from(schema.shareLink).where(eq(schema.shareLink.roleId, roleId));
  await tx.delete(schema.shareLinkViewer).where(inArray(schema.shareLinkViewer.shareLinkId, links));
  await tx.delete(schema.shareLink).where(eq(schema.shareLink.roleId, roleId));
  await tx.delete(schema.jobBoardPost).where(eq(schema.jobBoardPost.roleId, roleId));
  await tx.delete(schema.roleTeamMember).where(eq(schema.roleTeamMember.roleId, roleId));
  await tx.delete(schema.legalHold).where(eq(schema.legalHold.roleId, roleId));
  await tx.delete(schema.roleSetupVersion).where(eq(schema.roleSetupVersion.roleId, roleId));
  await tx.delete(schema.role).where(eq(schema.role.id, roleId));
  return { status: "draft" };
}
