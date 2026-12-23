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
  summary: Kept setup copies (hd-staff-draft) are shared between tabs on a device, and focus is not moved after Discard. (A copy older than the role's latest save is no longer restored by itself.)
  evidence: Edge-case review of fix/save-resilience. Both are rare for one hiring manager.
  note: Left 2026-12-22: per-tab copies would lose work when a tab is closed.

- source_plan: `https://github.com/Wilkejd24/hiring-dashboard/pull/263`
  summary: Submitting `/sign-in` with JavaScript off gives a 500, whether the page was stored or rendered (`Referrer-Policy: no-referrer` sends `Origin: null`, which Next refuses for a server action).
  evidence: Seen 2026-12-22 against a local Worker; older than the stored pages. BMad HQ: leave it.

- source_plan: `https://github.com/Wilkejd24/hiring-dashboard/pull/268`
  summary: Do not reopen cold-request CPU or server minification without new evidence. First-request CPU on a fresh Worker (local, median of 7, about ±60 ms): Today 400-461 ms, `/roles` 324-362, `/roles/[id]` 395-476, a 404 231, get-session 268. It goes on app chunks, Next, the chunk runtime, GC, drizzle, zod and better-auth; the PDF, docx, AI and email libraries already load only when used. Nothing deferrable would save 100 ms. `"minify": true` in wrangler.jsonc shrank the upload (21.5 to 13.9 MB, gzip 4.77 to 4.14 MB) and made first requests slower (Today 602, `/roles` 595, role 655).
  evidence: Measured 2026-12-23, perf round 3: a fresh `wrangler dev` for each request, CPU profile with idle gaps capped at 1 ms (uncapped, waiting is charged to whatever ran last).
  note: Production looked about twice as slow as local.
