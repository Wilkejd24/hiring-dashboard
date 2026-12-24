import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { AppRole } from "@/src/core/schema";
import { getAuth } from "./auth";
import { appRoleLabel } from "./permissions";

export type StaffSession = {
  userId: string;
  name: string;
  email: string;
  appRole: AppRole;
  /** Story 21.1: read from the user row on every request, so switching it off works at once. */
  financeAccess: boolean;
  /** Story 22.1: likewise. */
  communicationsAccess: boolean;
};

export { appRoleLabel };

/**
 * The signed-in staff member for these request headers, or null. Rebuilt from
 * the user row on every call, so a role change applies on the next request
 * (E01-REQ-09).
 */
export async function staffSessionFrom(requestHeaders: Headers): Promise<StaffSession | null> {
  // Never slide the session here: pages cannot set cookies, so a refresh would
  // move the database expiry without the cookie. Only the auth route (called by
  // SessionKeepAlive) slides both.
  const result = await getAuth().api.getSession({
    headers: requestHeaders,
    query: { disableRefresh: true },
  });
  if (!result || result.user.active === false) return null;
  return {
    userId: result.user.id,
    name: result.user.name,
    email: result.user.email,
    appRole: result.user.appRole as AppRole,
    financeAccess: result.user.financeAccess === true,
    communicationsAccess: result.user.communicationsAccess === true,
  };
}

/** The signed-in staff member for this request, or null (once per request). */
export const getStaffSession = cache(async (): Promise<StaffSession | null> => staffSessionFrom(await headers()));

/** For staff pages: the signed-in staff member, or a redirect to sign-in. */
export async function requireStaffSession(): Promise<StaffSession> {
  const staff = await getStaffSession();
  if (!staff) redirect("/sign-in");
  return staff;
}

/**
 * E01-REQ-15: until the launch check passes, staff pages say the data is test
 * data. Only a real calendar date `YYYY-MM-DD` (the day it passed) turns the
 * banner off; unset, blank, `yes` or an impossible date like `2026-13-40` keeps it.
 */
export function isLaunchChecked(value: string | undefined = process.env.LAUNCH_CHECK_DATE): boolean {
  const date = value?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}
