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
