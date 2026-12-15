- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-readable-type-in-the-staff-app-plan.md`
  summary: The role setup page's stage numbers (`stage-editor.tsx`, `text-[#8b8885]`) are lighter than DESIGN.md App typography rule 7 allows (no lighter than `#6d6a66` on white; about 3.5:1 at 12px).
  evidence: Found in story 2.6 review; story 2.6's invariant forbade colour changes, so Sally (UX) should decide the new colour.
- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/tickets/story-send-a-message-from-the-profile-plan.md`
  summary: A message stuck in Sending that is retried more than 24 hours after its last attempt may be delivered twice, because Resend keeps idempotency keys for 24 hours.
  evidence: Edge-case review of story 5.1; needs the Worker cut off mid-send and no retry for a day. Settle by deciding whether to refuse retries of Sending rows older than 24 hours (with an explanation) or accept the risk.

- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/tickets/story-the-applicants-own-page-plan.md`
  summary: Prune replaced `applicant_link` rows and purge them with their application (Epic 6 retention; any future wipe must delete `applicant_link` first).
  evidence: Story 4.2 review #16 — rows are never deleted; `applicant_link.application_id` has no cascade; growth is bounded by the link-again rate limit.
