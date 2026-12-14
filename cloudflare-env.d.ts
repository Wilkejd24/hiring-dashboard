// Bindings and settings the Worker receives. Values live in Cloudflare settings
// (or .dev.vars locally), never in the repository.
interface CloudflareEnv {
  ASSETS: { fetch: typeof fetch };
  HYPERDRIVE: { connectionString: string };
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  FIRST_ADMIN_EMAIL?: string;
  LAUNCH_CHECK_DATE?: string;
}
