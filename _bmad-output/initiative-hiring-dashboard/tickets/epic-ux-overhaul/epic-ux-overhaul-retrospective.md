---
epic: epic-ux-overhaul
date: 2026-12-16
verdict: accepted-with-open-items
criteria: declared
headless: true
---

# Retrospective: Epic 7, UX overhaul

Short headless retrospective, run by a worker session for BMad HQ. Evidence: the epic file, `tickets.toml`, the 21 story files, the UX review (`ux-overhaul/ux-overhaul-review.md`), PR bodies and GitHub timestamps for #86 to #117, and `git log --first-parent origin/main` at `61ec239`.

## Epic summary

| Ref | Story | PR (merge) | Ref | Story | PR (merge) |
| --- | --- | --- | --- | --- | --- |
| 7.1 | One vocabulary and a /roles address | #90 (`327d7cf`) | 7.12 | Record a vote and finish the step | #111 (`67e3589`) |
| 7.2 | Ended roles open on every candidate | #99 (`519e843`) | 7.13 | Decline and tell in one dialog | #113 (`5a17bd2`) |
| 7.3 | Compact header on iPhone | #93 (`c96c9d9`) | 7.14 | Forward moves without a typed reason | #114 (`41a571e`) |
| 7.4 | Candidate list fits an iPhone | #98 (`276fc88`) | 7.15 | Share selected candidates | #109 (`20b5717`) |
| 7.5 | Needs-you rules | #92 (`53e0671`) | 7.16 | One Settings page | #94 (`4606b24`) |
| 7.6 | Needs-you home | #103 (`8a5a9b4`) | 7.17 | Apply on iPhone in fewer scrolls | #97 (`ee855b3`) |
| 7.7 | Role menu and committee link tab | #106 (`daa7e30`) | 7.18 | Interviewer notes to write | #116 (`3a0401f`) |
| 7.8 | Profile header with three actions | #96 (`21d47e0`) | 7.19 | Records dates, hold links, clearer refusals | #95 (`20c4bed`) |
| 7.9 | Profile in three sections | #102 (`824d345`) | 7.20 | Previous and next candidate | #115 (`8e097aa`) |
| 7.10 | One activity timeline | #107 (`5de1176`) | 7.21 | Role setup in steps | #104 (`587d1b1`) |
| 7.11 | Profile follows the stage | #105 (`d631417`) | | | |

- All 21 stories merged on 2026-12-15, between 17:06Z and 22:04Z. Docs PRs #86, #87, #88, #100 and #101 set the epic up.
- No story added a migration, as the epic required.
- Before this run, no Epic 7 plan was ever committed and no story PR updated its ticket, so the tree read all 21 stories as backlog. This run marked all 21 **built** with `tickets.py mark` (frontmatter-only plans). None is **done**: no story has a dated Safari or iPhone check yet. The hiring manager skipped those checks for now and records them later. The steps are in [docs/checklists/safari-iphone-checks.md](../../../../docs/checklists/safari-iphone-checks.md).
- The full e2e suite on main was not re-run here.

## What went well

- The hiring manager's four top pains (profile too long, no to-do list, too many clicks to decide, hard on an iPhone) each map to merged stories: 7.9/7.11, 7.5/7.6, 7.12/7.13/7.14 and 7.3/7.4/7.17.
- Lanes with owned files let three builders work at once, and 21 stories merged in about five hours with no migration and no lost work.
- Story 7.1 merged first and alone, as planned, so the wording changes did not collide with the lanes.
- The Epic 6 action to run the **full** Playwright suite before merge was mostly followed (#92 to #99, #103, #104, #106, #109, #116). PR #89 fixed the `users.spec` name collision that #90 still showed red.
- 7.8 resolved a real conflict with Epic 5's story 5.5 (#91) by moving the decision prompt into the new profile header (`c32862b`).

## What went wrong

| # | Finding | Source | Disposition |
| --- | --- | --- | --- |
| F1 | **No plans and no ticket updates.** Builders worked from the story files only. No plan, decision record or review triage log was committed for any of the 21 stories, so review findings live only in PR bodies, and several bodies report no test results (#96, #102, #107). | `git log --all -- epic-ux-overhaul/`; PR bodies | Process (P3). |
| F2 | **A duplicate PR was opened on a wrong belief.** #117 says "the stacked #115 closed when its base branch was deleted", but GitHub records #115 as merged at 21:59:00Z (`8e097aa`). #117 was closed unmerged at 22:15Z; its tree equals `8e097aa`, so nothing was lost. #113, #114 and #115 also say "stacked on…" although each was opened after the story it stacks on had merged. Lane A stacked by merging the previous story's branch into its own. | GitHub PR timestamps; `git rev-parse 38d2b21^{tree} 8e097aa^{tree}` | Accept. Process (P5). |
| F3 | **Lane D did not wait.** Story 21 has `after = [17, 18, 20]`, but #104 merged at 19:55Z, before 20 (#115) and 18 (#116). No conflict resulted, because 18 and 20 do not touch setup. | `tickets.toml`; merge order | Accept. Process (P2). |
| F4 | **Stories edited other lanes' files and specs.** 7.20 moved lane B's list logic into a new `list-order.ts`. 7.11, 7.15 and 7.20 edited other lanes' e2e specs, and 7.18 needed four spec-fix commits for sign-in and name collisions. | PR #105, #109, #115, #116 | Accept (it merged green). The e2e suite still has no guard against shared names (Epic 6 A2(c)). |
| F5 | **The full suite often ran before the last merge of main, not after.** #94, #98, #99, #103, #106 and #109 report it only before their last main merge, so the merged tree was typechecked but not e2e-tested. | PR bodies | Process (P4). |
| F6 | **Deviation from E07-REQ-83:** the role ⋯ menu lists the status changes directly instead of behind one "Change status…" item. | PR #106 | Accept; reconcile the spec (A1). |
| F7 | **Scope was added mid-build.** #100 added E07-REQ-113/114 to story 7.9 while it was being built; the builder absorbed it (`e0842b8`). | PR #100; commit times | Accept. |

## Previous-retro follow-through (Epic 6)

| Epic 6 action | Landed? | Evidence |
| --- | --- | --- |
| A1 e2e name collision | Yes | PR #89; full suite 31/31 |
| A2(a) Playwright job in CI | No evidence found | `.github/workflows/deploy-preview.yml` has no Playwright job |
| A2(b) full suite before merge | Mostly | PR bodies above; F5 |
| A2(c) duplicate-name guard | No evidence found | — |
| A3 independent review for personal-data stories | Yes | PR #91 full review; Epic 8 PRs |
| A4(d) flaky `candidates.test.ts` | No | Flake seen again in #106 |
| A5 owed Safari checks | No | No dated record in the 6.7, 6.10 or 6.11 plans |
| A6 reconcile 6.11 | Yes | PR #89 |
| A7 spec reconciliation | Partly | E06-REQ-15a not renumbered; 6.10 `deferred:` header remains |
| A8 migration snapshot-chain guard | No | `tests/integration/migration-journal.test.ts` does not check `prevId` |
| A9 Playwright browser note | Yes | README (PR #89) |

## Action items

| # | Action | Owner |
| --- | --- | --- |
| A1 | Spec reconciliation: record the E07-REQ-83 deviation (F6) in the epic file. | Sofia (PO), through `bmad-agent-po` |
| A2 | Carry forward Epic 6's open items: Playwright in CI (A2a), a duplicate-name guard (A2c), the flaky `candidates.test.ts` (A4d), the snapshot-chain guard (A8). | Cleanup batch session |
| A3 | Record the dated Safari and iPhone checks from the checklist, then mark each story done. | Hiring manager (records), Sofia (marks done) |
| P2 | Process: before merging, the coordinator checks every `after` gate and holds the PR until its gates are merged. | BMad HQ |
| P3 | Process: each build PR includes its plan (with review triage and test results), and the builder marks the story `built` with `tickets.py mark` in the same PR. | Builders, checked by BMad HQ |
| P4 | Process: run the full e2e suite after the last merge of main, or in CI, not before it. | Builders; BMad HQ |
| P5 | Process: before reopening or replacing a PR, check its state with `gh api repos/<owner>/<repo>/pulls/<n>`. Stack by merging branches, never by setting a PR's base to another story branch. | Builders |

(P1, the coordinator assigning migration numbers, is in the Epic 8 and 9 retrospectives. Epic 7 added no migrations.)

## Decision records

None proposed. The UX decisions D0 to D8 are recorded in the UX review §9 and the epic Notes.

## Acceptance verdict

**accepted-with-open-items** (declared criteria). Every ticket is finished (`built`), no migration was added, and Settings with redirects is delivered (#94). Open: the dated Safari and iPhone checks for every story and the iPhone walk-through in Done when (deferred by the hiring manager's decision), and "the full e2e suite passes", which this run did not re-verify on main.

## Open questions

- None new. The hiring manager may want to confirm F6 (status changes listed directly in the role menu).

## Assumptions

- Headless run. The epic was resolved from its folder; `pending_tickets` was empty after the stories were marked built.
- The machine verdict counts the deferred Safari and iPhone checks as open items, not as a failure, because the hiring manager chose to skip them for now.
- Action items were proposed without the hiring manager; nothing was applied.
- The full multi-reviewer `bmad-review` over the epic diff was not run. The scope was narrowed to PR bodies, timestamps and merge history.
