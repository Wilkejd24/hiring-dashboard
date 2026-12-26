// Bindings and settings the Worker receives. Values live in Cloudflare settings
// (or .dev.vars locally), never in the repository.
interface CloudflareEnv {
  ASSETS: { fetch: typeof fetch };
  HYPERDRIVE: { connectionString: string };
  /** Private R2 bucket for documents; reached only through data/platform/files.ts (AD-16). */
  DOCUMENTS: import("./data/platform/files").R2BucketLike;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  /** Story 19.13: the staff portal's own address. Unset: staff use BETTER_AUTH_URL like everyone else. */
  STAFF_URL?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  FIRST_ADMIN_EMAIL?: string;
  LAUNCH_CHECK_DATE?: string;
  /** Signs the 5-minute /files/<token> links (HMAC-SHA256); at least 32 characters. */
  FILE_LINK_SECRET?: string;
  /**
   * Google Cloud Vision API key, restricted to the Vision API (AD-19). Read only
   * by data/platform/ocr.ts and sent only in the X-Goog-Api-Key header. Unset:
   * scanned PDF pages stay unread.
   */
  GOOGLE_VISION_API_KEY?: string;
  /** Anthropic API key for Draft with AI (AD-32). Read only by data/platform/ai.ts. Unset: the button is hidden. */
  ANTHROPIC_API_KEY?: string;
  /** Cloudflare Turnstile secret for the public apply form (AD-E4-4). Unset: the bot check is skipped. */
  TURNSTILE_SECRET_KEY?: string;
  /** Turnstile site key (public), shown in the apply page's widget. */
  TURNSTILE_SITE_KEY?: string;
  /** Google OAuth client ID (Internal app, Web application) for Settings > Calendar (Epic 14). Read only by data/platform/google-calendar/. Unset: the tab says Google Calendar isn't set up. */
  GOOGLE_CLIENT_ID?: string;
  /** Google OAuth client secret for the same client. Secret; never logged. Unset: the tab says Google Calendar isn't set up. */
  GOOGLE_CLIENT_SECRET?: string;
  /** Seals the Google refresh token (AES-256-GCM): 32 random bytes, base64 (`openssl rand -base64 32`). Secret; never logged. Unset: the tab says Google Calendar isn't set up. */
  GOOGLE_TOKEN_KEY?: string;
}
