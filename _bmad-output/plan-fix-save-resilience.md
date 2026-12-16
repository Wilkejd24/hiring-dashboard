---
title: 'Save resilience: keep unsaved role setup work, honest save errors, stable action ids'
type: bugfix
ticket: ''
created: '2026-12-16'
status: done
baseline_revision: '5b7c44cedc54e88ce9c6c2da3773095f81afc3e5'
route: oneshot
route_source: pinned
risk: medium
review: quick
review_source: pinned
lenses_ran: [edge-case-hunter]
review_loop_iteration: 0
context: [docs/brand/DESIGN.md]
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The hiring manager lost long role-setup text to "Couldn't save. Check your connection and try again." The cause is version skew. Next 16 hashes every Server Action ID with the build's action key, and a fresh CI build makes a new key, so all 69 IDs change on every deploy (about 25 a day). A setup page opened before a deploy then calls IDs the new Worker doesn't know. Next throws `UnrecognizedActionError` (404 + `x-nextjs-action-not-found: 1`), and the forms' bare `catch {}` blamed the connection. The typed text was then lost on reload.

**Approach:** (1) Keep unsaved role setup input in localStorage, per role and step. Restore it on load with a quiet "Restored your unsaved changes" note and a Discard option, and clear it once saved. (2) Classify save failures: "updated" gets the app-was-updated message with a Reload button, "network" keeps the connection wording, anything else gets reload advice. (3) Prevent the skew by keeping `.next/cache/.rscinfo` between deploys in CI, so action IDs stay the same.

**Success signal:** After a deploy, a stale setup page shows "The app was just updated…" with Reload, and after the reload the typed text is back and saves.

</frozen-after-approval>

## Tasks & Acceptance

**Execution:**
- [x] `app/(staff)/save-failure.ts` -- pure `saveFailureKind`/`saveFailure` classification and messages
- [x] `app/(staff)/kept-changes.tsx` -- `useKeptChanges` (localStorage `hd-staff-draft:` + 7-day expiry), `RestoredNote`, `SaveProblemText` (Reload button bypasses the unsaved guards)
- [x] `app/(staff)/roles/[roleId]/setup/role-details-form.tsx`, `online-applications-form.tsx` -- fields start from a `values` state, remounted on restore or discard
- [x] `stage-editor.tsx` (past Draft only), `steps-editor.tsx` (questions and steps) -- kept changes plus the honest error
- [x] `app/(staff)/roles/ui.tsx` -- `useUnsavedGuard` lets a deliberate Reload through
- [x] `app/(staff)/roles/actions.ts`, `step-actions.ts` -- the server-side failure message no longer blames the connection
- [x] `.github/workflows/deploy-preview.yml` -- cache only `.next/cache/.rscinfo` (rolling key)
- [x] `tests/integration/save-failure.test.ts`, `tests/e2e/save-resilience.spec.ts`

**Acceptance Criteria:**
- WHEN a setup save fails because the server doesn't know the action, the step shall show "The app was just updated. Your changes are kept — reload to save them." with a Reload button.
- WHEN the person reloads, the step shall restore the unsaved values with "Restored your unsaved changes." and Discard.
- WHEN the save succeeds, the kept copy shall be removed.
- WHEN the request gets no answer, the message shall keep the connection wording, with no Reload button.
- No applicant data is stored, and no new log fields are added.

## Implementation Notes

Fast mode, as HQ asked. Implemented directly, then recorded here; one edge-case reviewer.

Repro: three local `next build`s. Two with a kept `.next/cache` shared all 69 action IDs. A clean build shared **0 of 69**. A clean build with only `.rscinfo` restored shared **69 of 69**. Neon cold start (0.5–2 s, README), the body limit (26 MB) and session expiry (a redirect to sign-in, not this message) are not the cause. The kept copy also covers session expiry.

## Review Triage Log

Pass 1 (edge-case-hunter): 13 findings. high 0, medium 4, low 6, false 0, maybe-false 0, duplicate 1, accepted risk 2.
- medium, patched: Reload skipped the guard with storage blocked. Now it skips only when a storage probe works.
- low, patched: the leave flag could stick if a reload was stopped. It now resets after 5 s.
- medium, patched: a chunk error while offline was classified "updated". Offline now wins, except for a stale action, where the server did answer. Unit test added.
- medium, patched: a malformed kept copy could crash `stages.map` on every load. Each restore now checks the shape and drops a bad copy.
- low, patched: a copy equal to the saved values showed the note. `restore` now returns false for it.
- low, patched: Discard left the save error and field errors showing. Both are now cleared.
- duplicate: the claim finding (offline chunk error) is the same as the offline finding above.
- low, deferred: two tabs on one step share a copy.
- medium, deferred: a copy can restore over a colleague's newer save.
- low, deferred: focus after Discard.
- low, accepted risk: GitHub evicts a cache after 7 days without a deploy, giving one skew then. Documented in the PR; a `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` secret would remove it but is a settings change.

## Verification

**Commands:**
- `npm run typecheck && npm run lint`
- `npx vitest run tests/integration/save-failure.test.ts tests/integration/log-fields.test.ts`
- `npx playwright test tests/e2e/save-resilience.spec.ts tests/e2e/setup.spec.ts tests/e2e/steps.spec.ts tests/e2e/job-description.spec.ts tests/e2e/apply-by-and-pay.spec.ts tests/e2e/listing-preview.spec.ts tests/e2e/roles.spec.ts tests/e2e/job-listings.spec.ts`
