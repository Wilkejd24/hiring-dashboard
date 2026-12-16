- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-readable-type-in-the-staff-app-plan.md`
  summary: The role setup page's stage numbers (`stage-editor.tsx`, `text-[#8b8885]`) are lighter than DESIGN.md App typography rule 7 allows (no lighter than `#6d6a66` on white; about 3.5:1 at 12px).
  evidence: Found in story 2.6 review; story 2.6's invariant forbade colour changes, so Sally (UX) should decide the new colour.
- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/tickets/story-send-a-message-from-the-profile-plan.md`
  summary: A message stuck in Sending that is retried more than 24 hours after its last attempt may be delivered twice, because Resend keeps idempotency keys for 24 hours.
  evidence: Edge-case review of story 5.1; needs the Worker cut off mid-send and no retry for a day. Settle by deciding whether to refuse retries of Sending rows older than 24 hours (with an explanation) or accept the risk.

- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/tickets/story-the-applicants-own-page-plan.md`
  summary: Prune replaced `applicant_link` rows and purge them with their application (Epic 6 retention; any future wipe must delete `applicant_link` first).
  evidence: Story 4.2 review #16 — rows are never deleted; `applicant_link.application_id` has no cascade; growth is bounded by the link-again rate limit.
- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/tickets/story-nobody-left-hanging-plan.md`
  summary: Logged contacts can't be edited or removed, so a wrong date or a wrongly ticked "This was the decision" stays and feeds the no-contact clock and story 5.4's told count.
  evidence: Story 5.3 review; no edit path exists. Needs a product decision (who may correct, with history and audit).
- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/tickets/story-nobody-left-hanging-plan.md`
  summary: Epic 6's purge must delete `logged_contact` (and `message`) rows before their application, since the foreign keys are ON DELETE no action.
  evidence: Story 5.3 review (intent alignment); migration 0016.

- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/epic-committee-review-and-decisions-retrospective.md` (A5)
  summary: Refactor share links. Split `src/hiring/share-links.ts` (staff link management, link-holder reads, throttle). Share one token, hash and base64url helper with Epic 4's `applicant-links.ts` (`toBase64Url` exists 3 times). Share one throttle helper with `intake.ts`. Use `clientAddress` (IPv6 /64 grouping) in `app/(apply)` too.
  evidence: Epic 3 retrospective F-A1 to F-A4; do it when share links are next touched.
- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/epic-committee-review-and-decisions-retrospective.md` (A6)
  summary: Test and edge backlog. Add a response-header test that `/review` pages send noindex and no-store. Test history wording for the 5 untested Epic 3 kinds. Close or refuse a "Record hire…" offer when the consistory vote it came from is no longer current.
  evidence: Epic 3 retrospective F-A7, F-R6, F-R2.
- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/epic-committee-review-and-decisions-retrospective.md` (A7)
  summary: Spec reconciliation. In the Epic 3 architecture, remove `share_link.dead` from the access table and record that OKR-3 is computed from the audit log. Reword the epic's OKR-3 Done-when bullet once the hiring manager answers Q2 (attachment count on an open role).
  evidence: Epic 3 retrospective F-A5, F-A6, F-A8; ADR `docs/decisions/adr-okr3-from-audit-log.md`.

- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/tickets/story-applicant-page-and-link-hardening-plan.md`
  summary: Concurrent submissions from one address can all pass the read-only rate pre-check and store their files (up to 30 MiB each) before the in-transaction count refuses them. Add an in-flight cap per address, or reserve a slot under the lock before storing, if abuse is seen.
  evidence: Story 4.6 review triage #8 (adversarial). Bounded by Turnstile: each submission needs a solved token.
- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/tickets/story-applicant-page-and-link-hardening-plan.md`
  summary: Opening an older and a newer personal link at the same moment can answer 303 /my with a cookie the next request refuses. Select the opened link FOR UPDATE and re-check replaced_at before setting the cookie.
  evidence: Story 4.6 review triage #10 (adversarial). Low; self-correcting (the applicant lands on /my/expired and uses the newer link).
- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/tickets/story-applicant-page-and-link-hardening-plan.md`
  summary: The applicant's page treats `document.uploaded_by IS NULL` as "the applicant sent it". Any future system-attached document (import, conversion, generated report) with a null uploader would show on /my. Add an explicit source column, or a test that every null-actor attach is applicant-originated, before adding such a path.
  evidence: Story 4.6 review triage #12 (adversarial). Today only intake and step uploads attach with a null uploader; INV-8 tests guard those.
- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/epic-candidate-messages-retrospective.md`
  summary: Local integration checks need hand-set database options — `createrole_self_grant` on the `hd` role for migrations.test.ts, and lock-wait tests that poll `pg_stat_activity` fail for a non-superuser (use `pg_locks`).
  evidence: Epic 5 retrospective F-P5 / A6; sandbox-only, passes in CI (hiring manager, 2026-12-15).
- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/tickets/story-message-rule-hardening-plan.md`
  summary: DONE in #91 (decided 2026-12-15 by BMad HQ: an archived profile is read-only). Was: Log contact (`logContact`) has no server-side archived check, so a call can still be logged on an archived person's application by a direct action call; the UI hides it, and send, retry and (since story 5.5) correct are refused.
  evidence: Story 5.5 builder report; `src/access/messages.ts`. Decide whether archived people's contacts are read-only (story 6.11 says messages and moves are); needs a one-line refusal and a test if yes.

- source_plan: `_bmad-output/plan-fix-save-resilience.md`
  summary: Kept setup copies (hd-staff-draft) are per device and per step, not per tab or per version. Two tabs share a copy, a copy can restore over a colleague's newer save, and focus is not moved after Discard.
  evidence: Edge-case review of fix/save-resilience. All three are rare for one hiring manager; a fix needs the saved version stored with the copy and a conflict note.
