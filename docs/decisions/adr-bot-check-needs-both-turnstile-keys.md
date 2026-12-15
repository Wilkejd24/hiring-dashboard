# The bot check runs only with both Turnstile keys; an outage asks the applicant to retry

**Context.** The public form uses Cloudflare Turnstile with a honeypot field and rate limits (E04-REQ-12, E04-REQ-13). A missing key, a half-configured pair, or a Cloudflare outage could block every real applicant.

**Decision.** The app skips the Turnstile check unless both `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are set; the honeypot and rate limits still run. When siteverify is down or slow, the app answers 503 "try again in a few minutes", records nothing and stores nothing. A siteverify result passes only when it succeeds and its hostname matches the host of `BETTER_AUTH_URL` and its action is `apply`.

**Why.** Story 4.1 (review #4, #5; commit `d293c54`) chose to fail open on configuration and to tell real people the truth during an outage, rather than refuse them as bots. BMad HQ added the hostname and action checks in story 4.2 (Plan Change Log; commit `0751661`). The launch check requires both keys. Governs E04-REQ-12.
