"use server";

import { cookies } from "next/headers";
import { APPEARANCE_COOKIE, appearanceOf } from "@/data/core/appearance";
import { requireStaffSession } from "@/data/identity/session";
import { appUrlIsHttps } from "@/data/platform/google-calendar/settings";

/**
 * Story 19.11: keeps the choice on this browser, not on the account. The server sets the cookie because Safari forgets
 * one set by a script after seven days.
 */
export async function setAppearanceAction(value: string): Promise<void> {
  await requireStaffSession();
  (await cookies()).set(APPEARANCE_COOKIE, appearanceOf(value), { path: "/", maxAge: 31_536_000, sameSite: "lax", httpOnly: true, secure: appUrlIsHttps() });
}
