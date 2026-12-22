- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/epic-committee-review-and-decisions-retrospective.md` (A5)
  summary: Refactor share links. Split `src/hiring/share-links.ts` (staff link management, link-holder reads, throttle). Share one token, hash and base64url helper with Epic 4's `applicant-links.ts` (`toBase64Url` exists 3 times). Share one throttle helper with `intake.ts`. Use `clientAddress` (IPv6 /64 grouping) in `app/(apply)` too.
  evidence: Epic 3 retrospective F-A1 to F-A4; do it when share links are next touched.
  note: Left 2026-12-22: still true; do it when share links are next changed (the `/my` address reads are in files Scheduling v2 is editing).

- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/epic-committee-review-and-decisions-retrospective.md` (A6)
  summary: Close or refuse a "Record hire…" offer when the consistory vote it came from is no longer current. (The `/review` header test and the history-wording tests are done.)
  evidence: Epic 3 retrospective F-A7, F-R6, F-R2.
  note: Left 2026-12-22: still true; needs a new check on the hire path for a rare two-people race.

- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/tickets/story-applicant-page-and-link-hardening-plan.md`
  summary: Concurrent submissions from one address can all pass the read-only rate pre-check and store their files (up to 30 MiB each) before the in-transaction count refuses them. Add an in-flight cap per address, or reserve a slot under the lock before storing, if abuse is seen.
  evidence: Story 4.6 review triage #8 (adversarial). Bounded by Turnstile: each submission needs a solved token.
  note: Left 2026-12-22: still true; the entry says to act only if abuse is seen, and each try needs a solved Turnstile.

- source_plan: `_bmad-output/plan-fix-save-resilience.md`
  summary: Kept setup copies (hd-staff-draft) are per device and per step, not per tab or per version. Two tabs share a copy, a copy can restore over a colleague's newer save, and focus is not moved after Discard.
  evidence: Edge-case review of fix/save-resilience. All three are rare for one hiring manager; a fix needs the saved version stored with the copy and a conflict note.
  note: Left 2026-12-22: still true; needs a UX decision on what to show when a kept copy is older than the saved version.
