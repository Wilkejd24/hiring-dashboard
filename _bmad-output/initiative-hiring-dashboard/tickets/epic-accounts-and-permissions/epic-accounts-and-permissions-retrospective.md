---
epic: epic-accounts-and-permissions
date: 2026-12-14
verdict: accepted-with-open-items
criteria: declared
headless: false
---

# Retrospective — Epic 1: Accounts and permissions

## Epic summary

- **Epic:** [epic-accounts-and-permissions.md](epic-accounts-and-permissions.md). It has 17 requirements (E01-REQ-01 to 17), 5 invariants (INV-1, 3, 9, 10, 11), no OKRs (OKR-3 is parked), and a `Done when` list. The criteria are **declared**.
- **Tickets, in build order:**

| Ref | Story | status / state | Plan | Delivered in |
| --- | --- | --- | --- | --- |
| 1.1 | [Hiring manager signs in by emailed link](tickets/story-hiring-manager-signs-in-by-emailed-link.md) | done / done | [plan](tickets/story-hiring-manager-signs-in-by-emailed-link-plan.md) | PR #1 (local build, `10fe043`) and PR #2 (deploy, `decb3b5`) |
| 1.2 | [Admin manages users and app roles, and every access is recorded](tickets/story-admin-manages-users-and-app-roles-and-every-access-is-record.md) | done / done | [plan](tickets/story-admin-manages-users-and-app-roles-and-every-access-is-record-plan.md) | PR #3 (`2185eb1`) |

- **Tickets still at `built`:** none. **Unfinished tickets (`pending_tickets`):** none.
- **Commit ranges.** Both plan baselines are on `HEAD`'s history. The 1.1 baseline is older.
  - 1.1: `36eaa1d..decb3b5` (baseline to the next baseline). 13 commits, 2 merges, both measured. 58 files changed, of which `package-lock.json` is 14,171 of the 16,553 added lines.
  - 1.2: `decb3b5..2185eb1`. The upper end is inferred and cut at the PR #3 merge: later commits on main are Epic 2 planning plus the `7a6268e` status-only "done" mark. 9 commits, 1 merge, measured. 40 files changed. The added/deleted volume is roughly doubled because review pass 1 reverted `aeb0ae8` and re-derived it (`79971f0`, `857ced2`).
- **`tickets.py trace`:** clean. No uncovered requirement IDs, no dangling covers or invariants, no covers drift. Both plans link and trace every covered ID. No OKRs are declared, and OKR-3 is parked by design.
- **Evidence inventory:**
  - **Read:** the epic file, `.memlog.md`, both story files and both plans in full (including the review triage logs, the 1.2 Plan Change Log, Implementation Notes and the Auto Run Result), `tickets.py status`, `find` and `trace`, `git_evidence.py` for both ranges, and the code diff `36eaa1d..2185eb1` (4,708 lines, excluding `_bmad*`, lockfile, migration snapshots and fonts).
  - **Re-run in this retro:** typecheck, lint, `npm test` and `npm run e2e`.
  - **Companions:** the architecture spine was opened only for its AD headings (AD-1 to AD-12). DESIGN.md was not needed for any finding.
  - **Run folders in the epic folder:** none.
  - **Previous retrospective:** none. This is the first epic in build order.
  - **Session logs:** not available to this run, so the process lessons below come only from the plans' logs and commit history.
  - **Story 1.2 preview check:** there is no written record in the plan or the repository. The only evidence is the subject of commit `7a6268e` and the hiring manager's report in this session's brief that the check was done on 2026-12-14 and passed. It is recorded here as **human-attested** (see F-P1).

## Findings

Each finding gets two dispositions: what to do about this instance (**fix now**, **defer**, **accept**) and what would prevent the next one.

**Provenance.**
- R-A: adversarial lens.
- R-E: edge-case lens.
- R-V: verification-gap lens.
- Retro: this run's own aggregate views, behavior check and probes.

The lens findings were re-checked against the code before routing. Findings whose source did not hold up, or that only repeat a decision already settled in a plan review, are listed under "Dropped or already settled".

### Spec-to-implementation reconciliation

| # | Finding | Source | Disposition | Prevention |
| --- | --- | --- | --- | --- |
| F-S1 | **INV-11 backups are not in place.** The epic's Boundaries say "S1 turns on the database's built-in backups". Neon's free plan has no restore window, so only manual snapshots exist. | 1.1 plan, Implementation Notes, "deploy steps 1-2" and "step 8" | **Accept** for the test-data preview (AD-12 keeps real applicants out). **Fix** at the launch check: action A2. | Check a free-tier plan's capabilities before a story promises a platform feature. |
| F-S2 | **The append-only audit trigger can be bypassed.** It does not stop `TRUNCATE` or the table owner disabling it. INV-9's "every access recorded" holds only against the app's own code paths. | `db/migrations/0002_audit_append_only.sql`; README "Audit events are append-only"; 1.2 review pass 1 | **Defer** to the launch check: action A1. | — |
| F-S3 | **Done-when item 4, deployed half.** "An interviewer's refused admin action appears … on the deployed app's log." Resend's test sender reaches only the account owner, so a test interviewer cannot receive a link on the preview. No written record shows an interviewer refusal on the deployed log. The test half is proven by `tests/e2e/users.spec.ts`. | Epic Notes (Resend open question); 1.2 story Verify (admin-only walkthrough); no 1.2 preview record | **Accept** (hiring manager, 2026-12-14): proven by tests until a verified sending domain lets a second address receive links. | The epic's Done when asked for a check the story's Verify did not include. Make story Verify cover every Done-when clause the story owns. |
| F-S4 | **Accepted deviations**, recorded so later retros stop re-flagging them: TypeScript 5.9 instead of 7.0.2; Neon runs Postgres 18.7 while tests use 16; `verification.id` is `text`; first-admin name derived from the email. | 1.1 plan Implementation Notes | **Accept** | — |

### Diff-scope review (the boundary between story 1.1 and story 1.2)

| # | Finding | Source | Disposition | Prevention |
| --- | --- | --- | --- | --- |
| F-R1 | **A signed-in user can change their own name outside the permission gate, with no audit event.** Story 1.1 mounts every Better Auth endpoint (`app/api/auth/[...all]/route.ts`), and Better Auth's `POST /api/auth/update-user` is on by default. Story 1.2 assumes every user change goes through `src/access/users.ts` behind `user.manage`. **Reproduced in this retro:** an interviewer posted `{name: "Jane Admin"}` and got 200, the name changed, and no audit row was written. `appRole` and `active` are `input: false`, so a user cannot raise their own role. The access log shows the actor's current name, so a rename also changes how that user's past events display. | R-A; probe run against local Postgres (throwaway test, deleted) | **Fix now:** action A4. This breaks E01-REQ-11 and INV-9 for user records, and Epic 2 builds on these actor names. | When a story mounts a third-party handler whole, list the endpoints it exposes and pin the allowed ones with a test. |
| F-R2 | **Tests never run before a deploy.** The only CI workflow runs typecheck and lint, then deploys to the preview. `npm test` (101 tests) and `npm run e2e` (7 tests) run only by hand. | `.github/workflows/deploy-preview.yml`; R-V | **Fix now:** action A5. | — |
| F-R3 | **The permission check uses a role that can be out of date.** `withAccess`/`assertAccess` check the role read by `getStaffSession` at the start of the request, outside the change's transaction. An admin demoted or deactivated while their request is in flight still completes one privileged change, and it is logged as allowed. | `src/access/index.ts` (assertAccess and withAccess); `src/identity/session.ts`; R-A, R-E | **Fix now** with A4: action A6. Epic 2 copies this gate shape. | — |
| F-R4 | **Sign-in link requests have no rate limit.** The sign-in form's server action calls `auth.api.signInMagicLink` directly, so Better Auth's HTTP rate limiter never runs for it. Each request either emails a staff inbox or writes a permanent `sign_in.refused` row with the typed address. The access log shows only the latest 200 events, so a flood pushes real events out of view. | `src/identity/sign-in.ts`; `src/identity/auth.ts` (sendMagicLink); `src/access/access-log.ts` (`ACCESS_LOG_LIMIT = 200`); R-A, R-E | **Defer** to before the launch check: action A7. | — |
| F-R5 | **Gaps between deactivation and sign-in.** Deactivation deletes sessions but leaves unexpired sign-in links, so a deactivate-then-reactivate within 15 minutes makes an old link work again. `isActiveUser` is read outside the deactivation transaction, so a session can be created just after deactivation commits. | `src/identity/users.ts` (setUserActiveTx); `src/identity/auth.ts` (session.create.before); R-A, R-E | **Fix now** with A4: action A8. | — |
| F-R6 | **Audit coverage holes.** First-admin creation writes no `user.created` event. A sign-in attempt by a deactivated user is logged as `unknown_or_inactive_email` with no user id, so it never shows on that user's page. `sign_in.succeeded` is written after the session commits, and a failure is only logged. | `src/identity/first-admin.ts` (no `recordAuditEvent`); `src/identity/auth.ts`; R-A | **Fix now** with A4 for the first two: action A9. **Accept** the third for now; revisit if audit-write failures are ever seen. | — |
| F-R7 | **Tests that would miss a regression.** The "demoted admin is refused on their next request" test builds the demoted actor by hand, so it never exercises the session-to-actor path that E01-REQ-09 depends on. No test covers `worker.ts` calling the HTTPS redirect before the app (INV-10); only the helper is tested. | `tests/integration/users.test.ts` lines 226-234; `tests/integration/https-redirect.test.ts`; `worker.ts`; R-V | **Fix now** with A4: action A10. | — |
| F-R8 | **Small edge cases.** `setUserActiveAction` treats a missing or odd `active` field as "deactivate". The session keep-alive runs only on a full page load, not on client-side navigation. | `app/(staff)/users/actions.ts` (setUserActiveAction); `app/(staff)/session-keep-alive.tsx`; R-E | **Fix now** with A4 (cheap): action A10. | — |
| F-R9 | **Typed email addresses are stored for good.** Every address typed into the public sign-in form is kept in the append-only `audit_event.details`, with no way to erase it. | `src/identity/auth.ts` (details.email); migration 0002; R-A | **Defer**, as a hiring-manager decision before the launch check: action A11. | — |
| F-R10 | **Any branch can be deployed to the preview by hand.** The workflow's `workflow_dispatch` trigger has no branch guard, which contradicts the commit "deploy preview only from main". | `.github/workflows/deploy-preview.yml` lines 6-10; R-E (claim) | **Defer**, as a hiring-manager decision: action A12. | — |

**Dropped or already settled.** These were re-raised by the lenses but were already triaged in a plan review, or are low enough to record and leave:
- Response timing reveals staff addresses. Rejected in 1.1 review #3; revisit with E05's jobs adapter.
- The access-log page also needs `user.manage`. Rejected in 1.2 review loop 1; revisit if the permission table changes.
- Sign-out swallows errors. Rejected in 1.1 review #4.
- Refused-link replays carry no user reference.
- Better Auth's IP header on Cloudflare. Folded into A7.
- Email matching differs between sign-in and user management. User management lowercases on insert, so this matters only for rows written outside the app; recorded, no action.
- The refusal audit write is not wrapped in its own error handling.
- Hyperdrive and URL-parsing robustness in `src/platform/`.
- A malformed `FIRST_ADMIN_EMAIL` is silent.
- Access-log filter values are stored unbounded. Folded into A7.

### Aggregate views

| View | Result | Source / scope |
| --- | --- | --- |
| Architecture delta | Layers point down: pages → `src/access` → `src/identity` → `src/core`/`src/platform`. Lint enforces this (`eslint.config.mjs`). There is one module-level two-way edge, `src/core/audit.ts` importing the type `Tx` from `src/platform/db`, which imports `src/core/schema`. It is type-only and makes no file-level cycle. **Accept.** The 1.2 Code Map originally put the gated user functions in Identity; review pass 1 caught it as `bad_plan` and the plan was amended. | Import grep over `src/`. A dependency-graph tool (madge) was not run, so this view is **narrowed** to import statements. |
| Duplication map | No duplicated logic across the two stories. Story 1.2 reused 1.1's `getStaffSession`, `nameFromEmail`, `ActionResult` (moved to `src/core/result.ts`) and the test helpers instead of rewriting them. | Diff; 1.2 Code Map |
| God-class / size growth | Largest current files: `src/identity/users.ts` 219 lines, `src/identity/auth.ts` 186, `app/(staff)/access-log/page.tsx` 183, `src/access/users.ts` 170. None is a god class. 1.2's plan carries `warnings: [oversized]` for the story, not for a file. | `wc -l`; `git_evidence.py` |
| Pattern divergence | None found. Both stories follow the same `ActionResult`, Zod, UUID v7 and `noun.verb` audit conventions. | Diff |

### Process (from plans and commits; no session logs)

| # | Finding | Source | Disposition | Prevention |
| --- | --- | --- | --- | --- |
| F-P1 | **Story 1.2's preview check left no written record.** Story 1.1's plan records each deploy step and the hiring manager's manual results. Story 1.2's plan ends at "Neon migrated (before merge)", and its `built` → `done` change carries only a commit subject. | 1.2 plan, Implementation Notes; commit `7a6268e` | **Fix now:** action A13. | Before marking a story `done`, write the preview check's date, who ran it and its results into the plan's Implementation Notes. |
| F-P2 | **Cloud sessions cannot deploy or reach Postgres directly.** Port 5432 is blocked, and the proxy replaces wrangler's asset-upload token. The team worked around both: migrations went over Neon's HTTPS endpoint, and deploys run from GitHub Actions. | 1.1 plan "deploy steps 1-2" and "3-5"; 1.2 plan "Neon migrated" | **Accept**; the workaround is documented. Hand-run migrations are a recurring risk; see A5's note. | — |
| F-P3 | **Wins the evidence confirms.** Story 1.2 made its gate shape, permission table and lint direction rules reusable for Epic 2. Review loops caught real defects each time: 1.1 found 2 patches, 1.2 found 1 bad plan, 5 patches and 1 more in loop 1. Re-run here, all suites are green: 101 integration tests, 7 e2e tests, typecheck and lint clean. | Plans' Review Triage Logs; this run | — | Keep the full-route review on high-risk stories. |

## Behavior verification

This retro re-ran the checks on `claude/epic-1-retro`, which matches main for code, against local Postgres 16:
- `npm run typecheck` and `npm run lint`: clean.
- `npm test`: 11 files, **101 passed**.
- `npm run e2e -- --trace off`: **7 passed**. This covers sign-in, the refused reused link, noindex, the session sliding, and admin managing an interviewer who is refused admin pages while the log shows it. The run used the installed Chromium 1243 through a scratch `PLAYWRIGHT_BROWSERS_PATH`.
- Probe (throwaway, deleted): `POST /api/auth/update-user` as an interviewer → 200, name changed, 0 audit events (F-R1).

The deployed preview was **not exercised by this run**. Deployed evidence is the hiring manager's checks: story 1.1's are written in its plan; story 1.2's on 2026-12-14 are human-attested only (F-P1).

## Previous-retro follow-through

There was nothing to follow through on: no previous retrospective file exists, because this is the first epic in build order.

## Action items

**Owners:**
- **HM:** the hiring manager.
- **Dev:** the developer (Amelia, `bmad-agent-dev`) through the normal build loop.
- **PO:** Sofia (`bmad-agent-po`).

Every item is **proposed**. Nothing here was applied by the retrospective.

| # | Action | Owner | When | Source |
| --- | --- | --- | --- | --- |
| A1 | **Launch check:** add a separate low-privilege database role for the app, without table ownership or `TRUNCATE` on `audit_event`, so neither the table owner nor a `TRUNCATE` can get around the audit log's append-only rule. | Dev builds; HM approves | Launch check (AD-12), before any real applicant data | F-S2 |
| A2 | **Launch check:** confirm daily backups (Neon paid plan or the spine's scheduled export) and test a restore. Also confirm Neon accepts only TLS connections (carried from 1.1). | HM decides the plan; Dev runs the restore test | Launch check (AD-12) | F-S1; INV-11, INV-10 |
| A3 | **Launch check:** remove the old `hiring-dashboard` Worker on Cloudflare. | HM | Launch check (AD-12) | Hiring manager's launch-check list |
| A4 | **Hardening story:** block Better Auth's self-service user routes (`/update-user` and any other user-mutating route), or allow-list the auth paths the route forwards. Add a test that `/update-user` returns 403. | PO tickets it; Dev builds | Before Epic 2's first story merges | F-R1 |
| A5 | Run `npm test` (with a Postgres service) in CI before `deploy:preview`, and the e2e suite if practical. Consider applying migrations in CI too, so Neon stops being migrated by hand. | Dev | With A4, before the next deploy from main | F-R2, F-P2 |
| A6 | Inside `withAccess`'s transaction, re-read the actor's role and active flag, then re-check permission before `run`. | Dev | With A4 (Epic 2 copies the gate) | F-R3 |
| A7 | Rate-limit sign-in link requests per address and IP, using `cf-connecting-ip` and durable storage. Cap or dedupe `sign_in.refused` rows for unknown addresses, and bound stored filter values. Add access-log paging and an action, outcome or time filter (PO to place this in the records epic if it is not hardening). | Dev; PO for paging | Before the launch check | F-R4 |
| A8 | On deactivation, also delete the user's pending sign-in links. Make the inactive-user session check safe against a concurrent deactivation. | Dev | With A4 | F-R5 |
| A9 | Write a `user.created` event for the first admin. Record a deactivated user's sign-in attempt against that user's id. | Dev | With A4 | F-R6 |
| A10 | Make the E01-REQ-09 test use the real session-to-actor path. Add a `worker.ts` test that `http:` gets a 308 before the app runs. Reject a missing or odd `active` value in `setUserActiveAction`. Run the keep-alive on navigation, not only on mount. | Dev | With A4 | F-R7, F-R8 |
| A11 | Decide how the audit log stores addresses typed at sign-in (hash, mask or keep) and how an erasure request would be handled. **Decided by the hiring manager 2026-12-14: mask** (first character of the local part, `***`, then `@` and the full domain, e.g. `j***@example.com`), for new rows only; existing rows are not rewritten (append-only). Implemented in story 1.3. Erasure handling for older rows is not decided. | HM, with Winston (architect) | Decided; built in story 1.3 | F-R9 |
| A12 | Decide whether a hand-started preview deploy may come from any branch. If not, add a `main`-only guard to `workflow_dispatch`. **Decided by the hiring manager 2026-12-14: main only.** A hand-started deploy from another branch fails before it deploys. Implemented in story 1.3. **Hiring manager 2026-12-14 (after the full review): GitHub-enforced** — the deploy job uses environment `preview`; a repository admin restricts it to `main` and moves `CLOUDFLARE_API_TOKEN` into it (README, "In CI"); the in-file step stays as a second check. Built in the story 1.3 follow-up PR. | HM | Decided; built in story 1.3 | F-R10 |
| A13 | Record story 1.2's 2026-12-14 preview check (who ran it, what was checked, result) in its plan's Implementation Notes. **First half done 2026-12-14:** recorded in the 1.2 plan from the hiring manager's answer. Ongoing: write every story's preview result into its plan before marking it done. | PO (with HM's details) | Done for 1.2; then every story | F-P1 |

**Spec reconciliation awaiting a human:** none proposed. F-S1 and F-S2 are already written as launch-check items. F-S3 depends on Q1.

## Decision records

These decisions pass the test (hard to reverse, surprising without context, a real trade-off, not already an AD in the spine). They were **proposed** to the hiring manager.

1. **Better Auth magic link over Auth.js.** Plan 1.1 Design Notes; commit `070db7c`; E01-REQ-01 to 04; AD-2 left the library open.
2. **One gate writes the permission check and the audit event in the change's own transaction, and dependencies point down (Access → Identity), enforced by lint.** Plan 1.2 Design Notes "Gate shape" and the Plan Change Log; commit `857ced2`; E01-REQ-11 to 13; INV-9.
3. **The audit log is append-only by a database row trigger, with a stated scope (it does not block `TRUNCATE` or the owner).** Plan 1.2; migration `0002_audit_append_only.sql`; INV-9.
4. **The HTTPS redirect lives in a custom Worker entry (`worker.ts`) in front of OpenNext.** Plan 1.1 "deploy steps 6-7"; commit `8acc5f3`; INV-10.
5. **Deploys run from GitHub Actions, not from Claude cloud sessions.** Plan 1.1 "deploy steps 3-5"; commit `657f5e1`.

Proposed location: `docs/decisions/adr-<slug>.md`, since the repository has no decisions folder. **Hiring manager, 2026-12-14: none written for now.** All five stay proposed here, and no ADR file was written.

## Acceptance verdict

**Verdict: accepted-with-open-items** (criteria **declared**). This is the machine verdict, **confirmed by the hiring manager on 2026-12-14**.

Evidence against `Done when`:

| Done when | Met? | Evidence |
| --- | --- | --- |
| On the deployed app, the admin signs in by emailed link, adds a test interviewer, and changes and deactivates that user. | Yes (human-attested for the 1.2 half) | 1.1 plan "step 8"; hiring manager's 2026-12-14 1.2 preview check (F-P1) |
| Tests sign in as an interviewer through captured email and show different pages and actions than the admin. | Yes | `tests/e2e/users.spec.ts`; re-run here, 7/7 |
| An expired or reused link is refused (E01-REQ-04). | Yes | integration and e2e tests; 1.1 preview check |
| An interviewer's admin-only attempt is refused and appears in the access log, in tests and on the deployed log (INV-1, INV-9). | Tests: yes. Deployed: not evidenced; accepted by the hiring manager as test-proven. | `users.spec.ts`; F-S3 |
| Every staff page shows the test-data banner; no page is indexable (AD-12, INV-3). | Yes | e2e `sign-in.spec.ts`; 1.1 preview headers |
| Tests cover sign-in, permission checks and audit records. | Yes | 101 integration tests incl. full role × permission table; re-run here |

Requirements: all 17 are traced and tested. F-R1 is a gap in E01-REQ-11 and INV-9 for self-renames.

Invariants:
- INV-1: met, except F-R1.
- INV-3: met.
- INV-9: met within the app's code paths; F-R1, F-R6 and F-S2 are open.
- INV-10: met on the preview, by the 308 redirect and Hyperdrive TLS.
- INV-11: not met; deferred to the launch check under AD-12.

None of the open items blocks closing the epic for a test-data preview. All are tracked above. F-R1 should be fixed before Epic 2 relies on actor names.

## Open questions

Resolved by the hiring manager on 2026-12-14:
- **Q1:** the deployed half of Done-when item 4 is accepted as proven by tests until a verified sending domain exists.
- **Q2:** verdict confirmed, accepted-with-open-items.
- **Q3:** no decision records written for now.

- **Q4:** answered 2026-12-14 through BMad HQ. The story 1.2 preview check covered all five Verify steps (add a test interviewer, change the role, deactivate, see each change in the access log, refused removing own admin role), and all passed. Recorded in the 1.2 plan.
