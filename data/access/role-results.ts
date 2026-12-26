// How a refusal becomes a result, for every access operation that answers with one.

import { fieldErrors } from "@/data/core/errors";
import { fail, type ActionResult } from "@/data/core/result";
import { type Permission } from "@/data/identity/permissions";
import { HiringInputError } from "@/data/hiring/errors";
import { AccessRefusedError, assertAccess, type Actor } from "./index";

/** E02-UX-104: the refusal message never mentions the record. */
export const FORBIDDEN_MESSAGE = "Only the hiring manager can do that.";
export const ROLE_NOT_FOUND = "This candidate isn't available."; // E02-UX-101 uses one text for a missing role or application

/**
 * Maps known refusals to results; anything else is a real failure and is thrown.
 * A domain refusal (AD-20) keeps its own message ("You can only edit your own notes.").
 */
export function hiringResult<T>(error: unknown): ActionResult<T> {
  if (error instanceof AccessRefusedError) return fail("forbidden", error.domainMessage ?? FORBIDDEN_MESSAGE);
  if (error instanceof HiringInputError) return fail(error.code, error.message, error.fields, error.details);
  throw error;
}

/**
 * Checks the permission before validating, so a refused attempt is recorded
 * even when its input is also invalid. Null when allowed.
 */
export async function permissionFirst<T>(
  actor: Actor | null,
  permission: Permission,
  action: string,
  record: { type: string; id?: string },
): Promise<ActionResult<T> | null> {
  try {
    await assertAccess(actor, { permission, action, record });
    return null;
  } catch (error) {
    return hiringResult(error);
  }
}

export const invalid = <T>(error: Parameters<typeof fieldErrors>[0]) =>
  fail<T>("invalid_input", "Check the highlighted fields.", fieldErrors(error));
