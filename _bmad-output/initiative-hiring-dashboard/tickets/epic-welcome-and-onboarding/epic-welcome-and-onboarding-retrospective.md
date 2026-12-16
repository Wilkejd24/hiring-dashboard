---
epic: epic-welcome-and-onboarding
date: 2026-12-16
verdict: accepted-with-open-items
criteria: declared
headless: true
---

# Retrospective: Epic 8, Welcome and onboarding

Short headless retrospective, run by a worker session for BMad HQ. Evidence: the epic file, the PRD and arch-epic run folders, `tickets.toml`, the seven story files, the two plans that exist (8.1, 8.6), PR bodies #108, #110, #112, #118, #119, #121, #122, #124, #125 and #129, and `git log --first-parent origin/main` at `61ec239`.

## Epic summary

| Ref | Story | PR (merge) | Migration | Status after this retro |
| --- | --- | --- | --- | --- |
| 8.1 | A clean Hired step | #121 (`8cf2fd6`) | `0031_onboarding` (was 0029, `7753378`) | built |
| 8.2 | Hired records kept | #119 (`1b17364`) | none | built |
| 8.3 | Onboarding checklist templates | #118 (`11a97b7`) | `0029_onboarding_templates` | built |
| 8.4 | Start onboarding | #122 (`07704e7`) | `0032_onboarding_tasks` | built |
| 8.5 | Welcome page | #125 (`3333905`) | `0037_welcome_kind`, `0038_welcome` (renumbered three times: `4ff3ae0`, `f173725`, `db43bbf`) | built |
| 8.6 | The new hire's own tasks | #124 (`61bf067`) | `0035_new_hire_details` (was 0033, `961081d`) | built |
| 8.7 | Due tasks and reminders | #129 (`ba7a28f`) | `0039_welcome_reminders` | built |

- All seven stories merged on 2026-12-15 to 16, in parallel with Epic 9.
- This run marked all seven **built** with `tickets.py mark`. None is **done**: no story has a dated Safari or iPhone check yet. The hiring manager skipped those checks for now and records them later. The steps are in [docs/checklists/safari-iphone-checks.md](../../../../docs/checklists/safari-iphone-checks.md).
- Only 8.1 and 8.6 had plans, and both were stale (8.1 said in-progress and named migration 0029; 8.6 said ready-for-dev). The other five plans are frontmatter-only, created by `mark` in this run.
- The full e2e suite on main was not re-run here.

## What went well

- The epic was refined, its eight open questions answered (D10 to D17), and all seven stories built and merged within one working session.
- The welcome page and the new hire's own tasks were built with personal-data reviews (PRs #122, #125, #129 cite them), following the Epic 6 action that personal-data stories get an independent review.
- Merge `f173725` did real integration work: it wired 8.6's task list into the 8.5 welcome page when the two met.
- Hired records are kept out of the purge (8.2), so the epic's legal boundary (pending the employment lawyer, OQ-4) holds.

## What went wrong

| # | Finding | Source | Disposition |
| --- | --- | --- | --- |
| F1 | **Migration numbers collided repeatedly between parallel builders.** 8.5's two migrations were renumbered three times; 8.1 and 8.6 once each. Main now skips 0034. #125's body still says 0034/0035. Across Epics 8 and 9 there were nine renumbering merges in about two hours. | `git log -- db/migrations/meta/_journal.json`; PR #125 | Process (P1). |
| F2 | **Build order slipped.** 8.6 started before 8.4 merged and merged before 8.5, although `tickets.toml` puts it after 8.5. Epic 9's 9.4 merged before 8.7, although both edit `src/comms`. | first-parent merge order; `tickets.toml` | Accept (no defect found). Process (P2). |
| F3 | **Plans were not kept.** Five of seven stories had no plan, and the two that existed were never updated past ready-for-dev or in-progress. | tree listing; plan frontmatter | Process (P3). |
| F4 | **Only 8.1 to 8.3 ran the full e2e suite.** 8.4 to 8.7 ran only the specs they touched. | PR bodies #122, #124, #125, #129 | Process (P4). |
| F5 | **Requirements delivered differently from the spec.** E08-REQ-53: a failed reminder has no Try again on the profile. E08-REQ-52: reminders run on the one-minute tick between 08:07 and 08:12, not on a third daily cron at 08:00. | PR #129 | Fix REQ-53 (A2). Accept REQ-52 and reconcile the spec (A1). |
| F6 | **Possible gap, not tested:** the daily link clean-up (`pruneApplicantLinksTx`, `src/hiring/purge.ts:348`) deletes a decided application's links 30 days after the decision. A welcome link could be deleted before 30 days after the start date when the hire was recorded more than 30 days earlier. #119 flagged that the onboarding stories needed to handle this. | `src/hiring/purge.ts:348`; PR #119 | Check and fix if real (A3). |
| F7 | **Items left by the PRs:** "Onboarding task due" counts hiring-manager tasks for every manager; a broken template fails quietly each day; a forwarded welcome link can't be revoked except by cancelling onboarding; staff can't download a company file. | PRs #118, #125, #129 | Defer to the cleanup batch for triage (A2). |

## Previous-retro follow-through

The previous epic in order, Epic 7, has its retrospective written in this same batch, so there were no prior items to follow through on. Epic 6's A3 (an independent review for personal-data stories) was followed (see What went well). Epic 6's A2(a) (Playwright in CI) is still not done, which is why F4 could happen.

## Action items

| # | Action | Owner |
| --- | --- | --- |
| A1 | Spec reconciliation: record in the epic file that reminders run on the one-minute tick (E08-REQ-52), and correct the stale migration numbers in the 8.1 plan and #125's notes. | Sofia (PO), through `bmad-agent-po` |
| A2 | Triage F5 (REQ-53 Try again) and F7 and fix what the hiring manager wants. | Cleanup batch session |
| A3 | Check whether the link clean-up deletes a welcome link early (F6); fix it if so. | Cleanup batch session |
| A4 | Record the dated Safari and iPhone checks from the checklist, then mark each story done. | Hiring manager (records), Sofia (marks done) |
| P1 | Process: the coordinator assigns migration numbers when it starts a build, one per story. | BMad HQ |
| P2 | Process: before merging, the coordinator checks every `after` gate and holds the PR until its gates are merged. | BMad HQ |
| P3 | Process: each build PR includes its plan, and the builder marks the story `built` with `tickets.py mark` in the same PR. | Builders, checked by BMad HQ |
| P4 | Process: run the full Playwright suite in CI on every PR (Epic 6 A2(a), still open). | Cleanup batch session |

## Decision records

None proposed. The epic's decisions D10 to D17 are recorded in its PRD and Notes.

## Acceptance verdict

**accepted-with-open-items** (declared criteria). Every ticket is finished (`built`). Open: the dated Safari and iPhone checks (deferred by the hiring manager), E08-REQ-53 (no Try again on a failed reminder), and the unconfirmed welcome-link expiry (F6).

## Open questions

- Q1: Should Start onboarding refuse when a "read and acknowledge" task has no file? #118 asked 8.4 to decide; no decision is recorded.
- Q2: OQ-4 (retention of hired records and emergency contacts) still waits on the employment lawyer. OQ-8 (whether basic staff records ever come in) waits on the hiring manager.

## Assumptions

- Headless run. The epic was resolved from its folder; `pending_tickets` was empty after the stories were marked built.
- The machine verdict counts the deferred Safari and iPhone checks as open items, not as a failure, because the hiring manager chose to skip them for now.
- Action items were proposed without the hiring manager; nothing was applied.
- The full multi-reviewer `bmad-review` over the epic diff was not run. The scope was narrowed to the plans, PR bodies and merge history. F6 is a code reading, not a test result.
