// The short results the calendar connect flow shows on the settings tab.

/** The short results the connect flow shows on the tab, by code (the URL carries only the code, never text). */
export const CALENDAR_NOTICES = {
  connected: { tone: "success", text: "Calendar connected" },
  disconnected: { tone: "success", text: "Calendar disconnected" },
  cancelled: { tone: "info", text: "Connection cancelled" },
  failed: { tone: "danger", text: "That didn't work. Try connecting again." },
  scopes: { tone: "danger", text: "Allow calendar access to connect" },
  offline: { tone: "danger", text: "Google didn't give the app offline access. Try again." },
  disconnect_first: { tone: "danger", text: "Disconnect the current calendar first" },
  not_set_up: { tone: "info", text: "Google Calendar isn't set up for this app yet" },
  not_connector: { tone: "danger", text: "Only the person who connected the calendar, or an admin, can reconnect it." },
  invalid_client: { tone: "danger", text: "Google didn't accept the app's client ID or secret. Re-check GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Cloudflare." },
  redirect_mismatch: { tone: "danger", text: "The redirect address in Google Cloud doesn't match this app." },
  expired: { tone: "danger", text: "The sign-in expired. Try connecting again." },
} as const;
export type CalendarNoticeCode = keyof typeof CALENDAR_NOTICES;

export function isCalendarNotice(code: string | null | undefined): code is CalendarNoticeCode {
  return typeof code === "string" && Object.hasOwn(CALENDAR_NOTICES, code);
}
