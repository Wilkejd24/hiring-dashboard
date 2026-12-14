import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { AppRole } from "@/src/core/schema";
import { getAuth } from "./auth";

export type StaffSession = {
  userId: string;
  name: string;
  email: string;
  appRole: AppRole;
};

const APP_ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  hiring_manager: "Hiring manager",
  interviewer: "Interviewer",
};

export function appRoleLabel(role: AppRole): string {
  return APP_ROLE_LABELS[role] ?? role;
}

/** The signed-in staff member for this request, or null. */
export const getStaffSession = cache(async (): Promise<StaffSession | null> => {
  // Never slide the session here: pages cannot set cookies, so a refresh would
  // move the database expiry without the cookie. Only the auth route (called by
  // SessionKeepAlive) slides both.
  const result = await getAuth().api.getSession({
    headers: await headers(),
    query: { disableRefresh: true },
  });
  if (!result || result.user.active === false) return null;
  return {
    userId: result.user.id,
    name: result.user.name,
    email: result.user.email,
    appRole: result.user.appRole as AppRole,
  };
});

/** For staff pages: the signed-in staff member, or a redirect to sign-in. */
export async function requireStaffSession(): Promise<StaffSession> {
  const staff = await getStaffSession();
  if (!staff) redirect("/sign-in");
  return staff;
}

/** E01-REQ-15: until the launch check passes, staff pages say the data is test data. */
export function isLaunchChecked(value: string | undefined = process.env.LAUNCH_CHECK_DATE): boolean {
  return Boolean(value?.trim());
}
