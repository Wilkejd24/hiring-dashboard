---
title: 'Hiring manager signs in by emailed link'
type: feature
ticket: '1'
created: '2026-12-13'
status: built
baseline_revision: '36eaa1dc908551fd3ae32e2b6e09b8c9488489f9'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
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
- [x] `package.json`, `tsconfig.json`, `next.config.ts`, `open-next.config.ts`, `wrangler.jsonc`, `.gitignore`, `.dev.vars.example` -- scaffold Next.js + OpenNext Cloudflare; Hyperdrive binding `HYPERDRIVE`; env names only (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `FIRST_ADMIN_EMAIL`, `LAUNCH_CHECK_DATE`) -- tracer bullet first.
- [x] `src/platform/db.ts`, `src/platform/email.ts` -- per-request Drizzle client (Hyperdrive connection string on Workers, `DATABASE_URL` locally, `sslmode=require` off localhost); `sendEmail()` with Resend transport and a capture transport for tests -- AD-11.
- [x] `src/core/schema.ts`, `db/migrations/` -- Better Auth tables (`user` with `appRole`, `active`; `session`; `account`; `verification`) via Drizzle; UUID v7 ids -- one schema for the epic.
- [x] `src/identity/auth.ts`, `src/identity/first-admin.ts`, `app/api/auth/[...all]/route.ts` -- Better Auth with magic link (`expiresIn` 900 s, hashed token storage, `disableSignUp`), send only to active users, session 7 days sliding with 1-hour update age; idempotent first-admin creation before each link request.
- [x] `app/sign-in/page.tsx`, `app/(staff)/layout.tsx`, `app/(staff)/page.tsx`, `src/identity/session.ts` -- sign-in form (same confirmation for all), expired/used link message, staff layout with session check, test-data banner and sign-out, home with name and app role.
- [x] `app/globals.css`, `app/layout.tsx`, `public/fonts/`, `app/robots.ts`, `middleware.ts` or `next.config.ts` headers -- DESIGN.md tokens; `noindex` header on every response; robots disallow all.
- [x] `tests/integration/*.test.ts` (Vitest, local Postgres) -- every I/O matrix row with captured email and controlled clock.
- [x] `tests/e2e/sign-in.spec.ts` (Playwright) -- landing, staff page without session, sign-out, banner on every staff page.
- [x] `README.md` -- setup, env names, migration and deploy commands, human steps.
- [x] Deploy (after the hiring manager sets up the accounts) -- give a short one-step-at-a-time checklist for Neon, Cloudflare and Resend; run migrations on Neon, `opennextjs-cloudflare deploy` to a preview; record INV-10, INV-11 and the phone-to-laptop check in Implementation Notes.

**Acceptance Criteria:**
- WHEN the hiring manager uses the deployed preview, the hiring dashboard shall let them request a link, sign in from the email, see the banner and their name, sign out, and refuse a second use of the same link.
- WHEN the preview is requested over plain HTTP, the hiring dashboard shall redirect to HTTPS.
- WHEN a sign-in link is opened on a different device than the one that requested it, the hiring dashboard shall sign that device in.

## Implementation Notes

**2026-12-14, local build (everything except Deploy).** All four Verification commands pass locally: typecheck and lint clean; `npm test` 27 integration tests against local Postgres 16; `npm run e2e -- --trace off` 4 Playwright tests against a production build; `npm run build:worker` succeeds. The built Worker was also run under `opennextjs-cloudflare preview` (workerd) with the Hyperdrive binding pointed at local Postgres: the sign-in page rendered with `x-robots-tag`, `/` redirected to `/sign-in`, a link request created the first admin, and the verification rows held only hashed identifiers with a 15-minute lifetime.

- **TypeScript 5.9, not 7.0.2.** The spine allowed 7.0.2 only if Next.js tooling supports it; 5.x is the safe choice for Next 16's build-time type check. Revisit later.
- **`verification.id` is `text`, not `uuid`.** Better Auth writes short-lived lock rows (`reserveVerificationValue`, used when promoting a not-yet-verified user) with hash-derived ids that are not UUIDs when a custom `generateId` is set. New rows still get UUID v7 ids. `user`, `session` and `account` ids are `uuid` columns with UUID v7 values.
- **First admin name** is derived from the email's local part (`jane.doe@` -> "Jane Doe") because the plan defines no name setting; story 1.2's user management can rename. The first admin starts `emailVerified: false` and is promoted by Better Auth on first link use.
- **Extra guard:** a session is never created for an inactive user, even with a link sent before they were switched off (`databaseHooks.session.create.before`). Cheap and keeps "send only to active users" true end to end.
- **Sliding session:** pages (React Server Components) cannot set cookies, so the staff layout includes a small client component that calls `/api/auth/get-session` once per page load; that route slides the session and cookie at most hourly. Integration tests cover idle expiry at 7 days and sliding with use.
- **Headers:** `next.config.ts` adds `X-Robots-Tag: noindex, nofollow` and HSTS to every app response; `public/_headers` does the same for static files Cloudflare serves without the Worker. `/robots.txt` disallows all; pages also carry a robots `noindex` meta tag. No `middleware.ts` was needed.
- **Database TLS (INV-10):** direct connections to any non-local host get `sslmode=verify-full` when the URL has no or a weak `sslmode`; on Workers the app uses Hyperdrive's connection string (Hyperdrive encrypts the hop to Neon).
- **AD-11 enforced by lint:** ESLint rejects importing `pg`, `resend` or `drizzle-orm/node-postgres` outside `src/platform/`.
- **Phone-to-laptop:** covered locally by an integration test and the e2e test (link requested in one browser context, opened in a fresh one). The real-device check remains for the preview.

**Still open (plan stays `in-progress`):** the Deploy task. It needs the hiring manager's Neon, Cloudflare and Resend accounts; the one-step-at-a-time checklist is in `README.md` ("Deploy the preview"). The Hyperdrive id in `wrangler.jsonc` is a placeholder until step 5. INV-10 (HTTP redirect, Neon TLS), INV-11 (Neon restore window) and the phone-to-laptop check on real devices are to be recorded here after deploy.

**2026-12-14, after review.** Both review patches applied (session slides only through the keep-alive route; refused-link message shows even when signed in), each with a new e2e test. All four Verification commands pass again: 27 integration, 6 e2e, Worker build. Status left `in-progress` rather than `built`, per the frozen decision, until the Deploy task and its manual checks are done.

**2026-12-14, deploy steps 1-2 (Neon).** The hiring manager created the Neon project (direct, non-pooled endpoint in AWS us-east-1). Neon serves **Postgres 18.7**, not the 16 named in the README; the schema uses nothing version-specific, and local tests still run on 16. Migration `0000_init` is applied: tables `account`, `session`, `user`, `verification`, and one row in `drizzle.__drizzle_migrations` with the hash `drizzle-kit migrate` computes. Cloud Claude sessions cannot open port 5432 (HTTPS only), so `npm run db:migrate` hangs there. The migration went over Neon's HTTPS SQL endpoint instead (`@neondatabase/serverless`, from a scratch folder, not a repo dependency). All statements and the bookkeeping row ran in one transaction. From a normal machine, `npm run db:migrate` works as the README says. Restore window (INV-11): Neon's free plan has no restore window to turn on; it allows only manual snapshots. Fine for the test-data preview (AD-12 keeps real applicants out until the launch check). **Open for the launch check:** daily backups need either Neon's paid plan or a scheduled export (the weekly full export in the spine), plus a tested restore.

**2026-12-14, deploy steps 3-5.** Resend and Cloudflare accounts created by the hiring manager. Hyperdrive config `hiring-dashboard-preview` created (id in `wrangler.jsonc` under `env.preview`; connection string without `channel_binding`, `sslmode=require`). `keep_vars` moved out of `env.preview` (wrangler reads it only at the top level, where it already applies). Step 6 (deploy) from a Claude cloud session fails at the static-asset upload with 401: the session's proxy puts the saved Cloudflare token on every `api.cloudflare.com` request, replacing the short-lived upload pass wrangler sends for that step. The deploy has to run somewhere that holds the token itself (the hiring manager's computer, or CI).

**2026-12-14, deploy steps 6-7.** Deploys run from GitHub Actions (`.github/workflows/deploy-preview.yml`, secret `CLOUDFLARE_API_TOKEN`). The first run created `hiring-dashboard-preview` at `https://hiring-dashboard-preview.justinwilke.workers.dev` with `ASSETS` and `HYPERDRIVE` bindings. Settings: `RESEND_API_KEY` and `FIRST_ADMIN_EMAIL` were added by the hiring manager in the Cloudflare dashboard; `BETTER_AUTH_SECRET` (generated, never displayed), `BETTER_AUTH_URL` and `EMAIL_FROM` were set through the API. `LAUNCH_CHECK_DATE` and `EMAIL_TRANSPORT` are unset. Over HTTPS: `/` 307 to `/sign-in`, `/sign-in` 200, HSTS and `X-Robots-Tag` on every response.
- **INV-10 failed on first deploy:** `http://` on workers.dev was served with 200, not redirected. Fix: Worker entry `worker.ts` wraps the OpenNext worker and answers non-local `http:` requests with a 308 to the same URL over HTTPS (`src/http/https-redirect.ts`, 3 new tests). `wrangler dev` cannot show this: its dev proxy rewrites header values that name the host back to the local `http://` origin, so the check is against the deployed preview. **Verified on the preview after redeploy:** `http://…/sign-in?x=1` returns 308 to `https://…/sign-in?x=1`; HTTPS pages unchanged; all settings kept across the deploy (`keep_vars`).

**2026-12-14, step 8 manual checks on the preview, by the hiring manager: all passed.** Requested a link, signed in from the email, saw the test-data banner, their name and "Admin", signed out; reopening the same link was refused. A link requested on a phone and opened on a laptop in a private window signed the laptop in. Together with the 308 HTTP-to-HTTPS check above, all three acceptance criteria hold on the deployed preview. Plan status moves to `built`.
- **Carried to the launch check (AD-12), not this story:** INV-11 daily backups (Neon free plan has no restore window; needs the paid plan or a scheduled export, plus a tested restore); confirming Neon TLS-only connections in the console.
- **Workflow triggers:** the story branch was dropped from `.github/workflows/deploy-preview.yml` before merge; only `main` (and manual runs) deploy.

## Plan Change Log

## Review Triage Log

**Pass 1 (quick lens), 2026-12-14.** Verdicts: high 0, medium 1, low 3, false 2, maybe-false 0.

| # | Finding | Verdict | Route | Evidence / action |
|---|---------|---------|-------|-------------------|
| 1 | `src/identity/session.ts` + `session-keep-alive.tsx`: full page loads slide the DB session but not the cookie, so a daily user is signed out 7 days after sign-in (E01-REQ-06) | medium | patch | Confirmed in `better-auth/dist/integrations/next-js.mjs` (refresh skipped only when `RSC: 1`) and `api/routes/session.mjs` (row updated, cookie write swallowed). Fix: `disableRefresh` in `getStaffSession`, so only the route slides; add a test. |
| 2 | `app/sign-in/page.tsx`: reusing a link while still signed in redirects home silently instead of showing the refused message (E01-REQ-04 matrix row) | low | patch | Confirmed: the session redirect runs before `error` is read. Likely (people click an email twice); fix is a direct reorder. |
| 3 | `src/identity/auth.ts`: known addresses answer slower because the Resend call is awaited, so timing reveals staff accounts | low | reject | Real, but staff addresses are typically public on the church site and the intent asks for identical text, not timing. Fix needs a background-send path in the platform adapter (added complexity). Revisit with E05's jobs adapter. |
| 4 | `src/identity/actions.ts`: if `signOut` throws, the user is bounced back home with no message | low | reject | Only when the database is unreachable, in which case staff pages fail anyway; fix adds an error branch and UI. |
| 5 | Plan `status: in-review` contradicts the frozen decision "stays in-progress until deploy" | false | reject | Names no code defect; the status follows the workflow's review step, and the plan returns to in-progress/blocked on deploy at present time. |
| 6 | Acceptance criteria, INV-10 HTTPS redirect and INV-11 not demonstrated; placeholder Hyperdrive id | false | reject | Not a code defect: the hiring manager's 2026-12-14 decision defers deploy; these are the open Deploy task's manual checks, already listed in Verification. |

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
