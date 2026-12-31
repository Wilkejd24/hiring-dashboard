// Changes a role's details and its public listing.

import { eq } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import type { Tx } from "@/data/platform/db";
import { HiringInputError } from "./errors";
import * as schema from "./schema";
import { type RoleSummary, lockRole, FILLED_MESSAGE, summary } from "./roles";
import { type RoleDetailsInput, type RolePublicInput, APPLY_BY_MESSAGE } from "./role-input";

export type RoleUpdate =
  | { changed: true; role: RoleSummary; fields: string[] }
  | { changed: false; role: RoleSummary };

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
  const fields: string[] = (["publicDescription", "takesApplications", "department", "location", "employmentType", "listingHook", "cardPhoto", "applyBy", "profileFile"] as const).filter(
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
      ...(input.profileFile !== undefined && { profileFile: input.profileFile }),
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
