---
title: 'Hiring manager signs in by emailed link'
type: feature
ticket: '1'
created: '2026-12-13'
status: in-progress
baseline_revision: '36eaa1dc908551fd3ae32e2b6e09b8c9488489f9'
route: full
route_source: auto
risk: high
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context:
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E01-REQ-01, E01-REQ-02, E01-REQ-03, E01-REQ-04, E01-REQ-05, E01-REQ-06, E01-REQ-07, E01-REQ-15, E01-REQ-16; INV-3, INV-10, INV-11

**Problem:** There is no app yet. The hiring manager cannot sign in, and later epics have no deployed base, database or email path to build on.

**Approach:** Scaffold the Next.js app from the architecture's seed, run it on Cloudflare Workers (OpenNext) against Neon Postgres through Hyperdrive, and add emailed-link sign-in with Better Auth's magic-link plugin, reaching the database and email only through `src/platform/` adapters.

**Decision (2026-12-14, hiring manager):** Build and test everything locally first, against a Postgres inside the session with no outside accounts. Set up Neon, Cloudflare and Resend afterwards, as a short one-step-at-a-time checklist with the hiring manager, then deploy. The plan stays `in-progress` until the deploy and its manual checks are done.

## Boundaries & Constraints

**Always:** INV-3 (no page indexable), INV-10 (HTTPS only, encrypted DB connection), INV-11 (Neon backups/restore window on). Store only hashed sign-in tokens. Sign-in links last 15 minutes and work once. Accounts are keyed to email (AD-2) so Google sign-in can be added later. UUID v7 IDs; UTC timestamps; Zod for input; DESIGN.md tokens for styling; secrets only in environment settings.

**Never:** Passwords or Google sign-in. Applicant data, share links or applicant pages (E02–E04). User management, permission gate, access log or audit events (story 1.2). Direct database or Resend calls outside `src/platform/`. Secrets in the repository.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E01-REQ-07 | First admin | No users; `FIRST_ADMIN_EMAIL` set | One active `admin` user with that email; repeated starts create none | Unset setting: no user created, sign-in page still renders |
| E01-REQ-01 | Known email | Active user's email | One email with a one-time link to that address | Send failure logged; same confirmation shown |
| E01-REQ-02/03 | Unknown or inactive email | Any other email | Identical confirmation text; zero emails | No error shown |
| E01-REQ-04 | Reused or 16-minute-old link | Link opened a second time, or after 15 min | Sign-in page says the link expired or was used, with the request form | No session created |
| Landing | Valid link | Fresh link | Staff home shows the user's name and app role | — |
| Staff pages | No session | Any `(staff)` page | Sign-in page | — |
| E01-REQ-05 | Sign out | Signed-in user | Session row deleted; staff home then shows sign-in | — |
| E01-REQ-06 | Idle 7 days | Session unused 7 days | Next request shows sign-in | — |
| E01-REQ-15 | Launch check unset | `LAUNCH_CHECK_DATE` unset | Test-data banner on every staff page | — |
| E01-REQ-16 / INV-3 | Any page | Any request | `X-Robots-Tag: noindex, nofollow` header; `/robots.txt` disallows all | — |
| Tokens | After a link request | Verification table | No plain token stored | — |

</frozen-after-approval>

## Code Map

Greenfield: the repo holds only `_bmad*/`, `docs/brand/` and `.gitignore`. No existing code to reuse or protect.

- `docs/brand/DESIGN.md` -- CSS tokens and `@font-face` block to copy into `app/globals.css`; fonts in `docs/brand/fonts/` (copy to `public/fonts/`).
- Architecture scaffold -- `app/(staff)`, `src/{core,identity,access,platform}`, `db/migrations/`; create only what this story uses.
- Versions (npm, 2026-12-13): next 16.5.1, react 19.3.1, better-auth 1.7.30, @opennextjs/cloudflare 1.21.0, wrangler 4.x, drizzle-orm 0.45.4, drizzle-kit 0.31.11, resend 6.44.0, zod 4.6.7, vitest 5.1.2, @playwright/test 1.66.0, tailwindcss 4.3.5, pg 8.x, uuid (v7).
- Local Postgres server is installed (`/usr/lib/postgresql/*/bin`); use it for integration and end-to-end tests.

## Tasks & Acceptance

**Execution:**
- [ ] `package.json`, `tsconfig.json`, `next.config.ts`, `open-next.config.ts`, `wrangler.jsonc`, `.gitignore`, `.dev.vars.example` -- scaffold Next.js + OpenNext Cloudflare; Hyperdrive binding `HYPERDRIVE`; env names only (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `FIRST_ADMIN_EMAIL`, `LAUNCH_CHECK_DATE`) -- tracer bullet first.
- [ ] `src/platform/db.ts`, `src/platform/email.ts` -- per-request Drizzle client (Hyperdrive connection string on Workers, `DATABASE_URL` locally, `sslmode=require` off localhost); `sendEmail()` with Resend transport and a capture transport for tests -- AD-11.
- [ ] `src/core/schema.ts`, `db/migrations/` -- Better Auth tables (`user` with `appRole`, `active`; `session`; `account`; `verification`) via Drizzle; UUID v7 ids -- one schema for the epic.
- [ ] `src/identity/auth.ts`, `src/identity/first-admin.ts`, `app/api/auth/[...all]/route.ts` -- Better Auth with magic link (`expiresIn` 900 s, hashed token storage, `disableSignUp`), send only to active users, session 7 days sliding with 1-hour update age; idempotent first-admin creation before each link request.
- [ ] `app/sign-in/page.tsx`, `app/(staff)/layout.tsx`, `app/(staff)/page.tsx`, `src/identity/session.ts` -- sign-in form (same confirmation for all), expired/used link message, staff layout with session check, test-data banner and sign-out, home with name and app role.
- [ ] `app/globals.css`, `app/layout.tsx`, `public/fonts/`, `app/robots.ts`, `middleware.ts` or `next.config.ts` headers -- DESIGN.md tokens; `noindex` header on every response; robots disallow all.
- [ ] `tests/integration/*.test.ts` (Vitest, local Postgres) -- every I/O matrix row with captured email and controlled clock.
- [ ] `tests/e2e/sign-in.spec.ts` (Playwright) -- landing, staff page without session, sign-out, banner on every staff page.
- [ ] `README.md` -- setup, env names, migration and deploy commands, human steps.
- [ ] Deploy (after the hiring manager sets up the accounts) -- give a short one-step-at-a-time checklist for Neon, Cloudflare and Resend; run migrations on Neon, `opennextjs-cloudflare deploy` to a preview; record INV-10, INV-11 and the phone-to-laptop check in Implementation Notes.

**Acceptance Criteria:**
- WHEN the hiring manager uses the deployed preview, the hiring dashboard shall let them request a link, sign in from the email, see the banner and their name, sign out, and refuse a second use of the same link.
- WHEN the preview is requested over plain HTTP, the hiring dashboard shall redirect to HTTPS.
- WHEN a sign-in link is opened on a different device than the one that requested it, the hiring dashboard shall sign that device in.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

- **Better Auth over Auth.js:** it runs on Workers, has a magic-link plugin with hashed token storage and a Drizzle adapter, and adds Google as a social provider on the same email-keyed user later. Links are not tied to the requesting browser, so phone-to-laptop works.
- **First admin "at start":** Workers has no startup hook, so `ensureFirstAdmin()` runs before each link request: if `user` is empty, insert the admin with `ON CONFLICT DO NOTHING` on email.
- **Idle limit:** session `expiresIn` 7 days, `updateAge` 1 hour, so expiry lands within an hour of 7 days idle.
- **Unknown email:** the magic-link `sendMagicLink` callback looks up an active user and returns silently when none, so the response is identical.
- **Capture email:** `EMAIL_TRANSPORT=capture` appends messages to a JSON-lines file tests read; never set on deployed environments.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: no errors
- `npm test` -- expected: all integration tests pass against local Postgres
- `npm run e2e -- --trace off` -- expected: all Playwright tests pass
- `npm run build:worker` -- expected: OpenNext Cloudflare build succeeds

**Manual checks (if no CLI):**
- Preview: the Verify walkthrough from the story; `http://` redirects; Neon connection uses TLS; Neon restore window on; link opened on a second device signs in.
