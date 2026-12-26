// The Google secrets and the app's own callback address, read from the Worker's settings.

import { staffUrl } from "@/data/core/addresses";
import { isKeyUsable } from "../secret-box";
import { GoogleCalendarError } from "./errors";

const CALLBACK_PATH = "/settings/calendar/callback";

// ---------------------------------------------------------------------------
// Settings read from the Worker's secrets

export type GoogleConfig = { clientId: string; clientSecret: string; tokenKey: string };

/** The three secrets, or null when any is missing (E14-REQ-07: the tab shows "isn't set up" and nothing breaks). */
export function googleConfig(): GoogleConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const tokenKey = process.env.GOOGLE_TOKEN_KEY?.trim();
  // The signed OAuth cookie needs FILE_LINK_SECRET too; without it Connect could only fail.
  const cookieSecret = process.env.FILE_LINK_SECRET ?? "";
  if (!clientId || !clientSecret || !tokenKey || !isKeyUsable(tokenKey) || cookieSecret.length < MIN_SECRET_LENGTH) return null;
  return { clientId, clientSecret, tokenKey };
}

export function isGoogleConfigured(): boolean {
  return googleConfig() !== null;
}

/** The staff address + `/settings/calendar/callback`, or null when the app's address is not a usable URL. */
export function redirectUri(appUrl: string | undefined = staffUrl()): string | null {
  const base = appUrl?.trim().replace(/\/+$/, "");
  if (!base) return null;
  try {
    const url = new URL(base + CALLBACK_PATH);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** True when the app is served over https (the OAuth cookie is then `Secure`). */
export function appUrlIsHttps(appUrl: string | undefined = staffUrl()): boolean {
  return appUrl?.trim().toLowerCase().startsWith("https://") ?? false;
}

export const MIN_SECRET_LENGTH = 32;

export function requireConfig(): GoogleConfig {
  const config = googleConfig();
  if (!config) throw new GoogleCalendarError("refused");
  return config;
}
