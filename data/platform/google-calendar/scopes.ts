// The permissions the app asks Google for.

/** The one scope list (E14-REQ-02). If Google refuses attendees or Meet under `calendar.events.owned`, this is the one constant to change. */
export const GOOGLE_SCOPES = "openid email https://www.googleapis.com/auth/calendar.freebusy https://www.googleapis.com/auth/calendar.events.owned";
export const REQUIRED_CALENDAR_SCOPES = ["https://www.googleapis.com/auth/calendar.freebusy", "https://www.googleapis.com/auth/calendar.events.owned"] as const;

/** Story 15.1: a staff member connecting their own calendar grants free/busy only. */
export const FREEBUSY_SCOPE = "https://www.googleapis.com/auth/calendar.freebusy";
export const SELF_SCOPES = `openid email ${FREEBUSY_SCOPE}`;

/** True when the space-separated `granted` scopes (as Google returned them) hold both calendar scopes. */
export function hasRequiredScopes(granted: string): boolean {
  const have = new Set(granted.split(/\s+/).filter(Boolean));
  return REQUIRED_CALENDAR_SCOPES.every((scope) => have.has(scope));
}
