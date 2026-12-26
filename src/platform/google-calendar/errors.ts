// What a Google call can fail with, and what a log line may say about it.

// ---------------------------------------------------------------------------
// Typed errors

export type GoogleErrorKind = "invalid_grant" | "not_found" | "unavailable" | "refused";

/** What a Google call can fail with. The message is the kind; it never carries a token, code or response text. */
export class GoogleCalendarError extends Error {
  constructor(
    readonly kind: GoogleErrorKind,
    /** Diagnostics from a 4xx answer: the HTTP status and Google's `error` as a safe enum. Never `error_description`. */
    readonly detail?: { status: number; oauth: GoogleOAuthError },
  ) {
    super(`Google Calendar call failed: ${kind}`);
    this.name = "GoogleCalendarError";
  }
}

/** Google's OAuth `error` values we log; anything else is "other" (E14 diagnostics). The text itself is never kept. */
export const GOOGLE_OAUTH_ERRORS = ["invalid_client", "invalid_grant", "redirect_uri_mismatch", "unauthorized_client", "invalid_request", "unsupported_grant_type", "access_denied", "other"] as const;
export type GoogleOAuthError = (typeof GOOGLE_OAUTH_ERRORS)[number];

export function oauthErrorOf(value: unknown): GoogleOAuthError {
  return typeof value === "string" && (GOOGLE_OAUTH_ERRORS as readonly string[]).includes(value) ? (value as GoogleOAuthError) : "other";
}

/** Log fields for a failed Google call: `{ kind }`, plus `{ status, oauth }` when Google answered with a 4xx. */
export function googleErrorFields(caught: unknown): { kind: GoogleErrorKind | "unknown"; status?: number; oauth?: GoogleOAuthError } {
  const kind = googleErrorKind(caught);
  return caught instanceof GoogleCalendarError && caught.detail ? { kind, status: caught.detail.status, oauth: caught.detail.oauth } : { kind };
}

/** The kind of a failure, for a log line (`{ kind }`); anything unexpected is "unknown". */
export function googleErrorKind(caught: unknown): GoogleErrorKind | "unknown" {
  return caught instanceof GoogleCalendarError ? caught.kind : "unknown";
}
