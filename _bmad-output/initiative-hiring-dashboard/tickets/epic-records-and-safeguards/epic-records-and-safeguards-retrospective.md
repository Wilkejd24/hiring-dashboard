---
epic: epic-records-and-safeguards
date: 2026-12-15
verdict: accepted-with-open-items
criteria: declared
headless: true
---

# Retrospective — Epic 6: Records and safeguards

## Epic summary

- **Epic:** [epic-records-and-safeguards.md](epic-records-and-safeguards.md). It declares E06-REQ-01 to 27 (22 and 23 dropped), 4 invariants (INV-1, 6, 7, 9), no OKRs and a `Done when` list. The criteria are **declared**.
- **Run mode:** headless (`-H`), started by BMad HQ's orchestrator. No one was asked questions. Questions about UX, the app's purpose or personal data are written as open items with a recommendation (see Open questions).
- **Constraint from BMad HQ (received during this run):** the hiring manager has asked Sally for a full UX review of the app. This retro proposes **no new UI features**. Deferred items that are UI features are marked **left to the UX review**, not action items.
- **Tickets, in build order** (`tickets.py status`):

| Ref | Story | status / state | Plan | Delivered in |
| --- | --- | --- | --- | --- |
| 6.1 | [Admin changes wait out a concurrent demotion](tickets/story-admin-changes-wait-out-a-concurrent-demotion.md) | done / done | [plan](tickets/story-admin-changes-wait-out-a-concurrent-demotion-plan.md) | PR #59 (`0ded03d`) |
| 6.2 | [Migrations run in CI before each preview deploy](tickets/story-migrations-run-in-ci-before-each-preview-deploy.md) | done / done | [plan](tickets/story-migrations-run-in-ci-before-each-preview-deploy-plan.md) | PRs #23, #24, #25 (before refinement) |
| 6.3 | [Launch check before the first real applicant](tickets/story-launch-check-before-the-first-real-applicant.md) | done / done | [plan](tickets/story-launch-check-before-the-first-real-applicant-plan.md) | PRs #29, #30; record #64 |
| 6.4 | [Import and text-search hardening](tickets/story-import-and-text-search-hardening.md) | done / done | [plan](tickets/story-import-and-text-search-hardening-plan.md) | PRs #26, #27 (before refinement) |
| 6.5 | [Minors background-check gate](tickets/story-minors-background-check-gate.md) | done / done | [plan](tickets/story-minors-background-check-gate-plan.md) | PR #62 (`6aa89a5`), migration 0022 |
| 6.6 | [Retention dates and legal hold](tickets/story-retention-dates-and-legal-hold.md) | done / done | [plan](tickets/story-retention-dates-and-legal-hold-plan.md) | PR #63 (`95096fb`), migration 0024 |
| 6.7 | [Daily purge](tickets/story-daily-purge.md) | **built / review** | [plan](tickets/story-daily-purge-plan.md) | PR #83 (`6ec6a13`), migration 0026 |
| 6.8 | [Export a candidate's record](tickets/story-export-a-candidates-record.md) | done / done | [plan](tickets/story-export-a-candidates-record-plan.md) | PR #71 (`7c789fa`) |
| 6.9 | [Export the whole system](tickets/story-export-the-whole-system.md) | done / done | [plan](tickets/story-export-the-whole-system-plan.md) | PR #72 (`1b2ed86`) |
| 6.10 | [A stuck message can't send twice](tickets/story-a-stuck-message-cant-send-twice.md) | **built / review** | [plan](tickets/story-a-stuck-message-cant-send-twice-plan.md) | PR #60 (`cf16543`); e2e fix PR #67 (`affbf2a`) |
| 6.11 | Remove an applicant added by mistake | **not on main** | plan on the PR branch | **PR #84, open, not merged** (head `338e3be`), migration 0027 |

- **Still at `built`:** 6.7 and 6.10. Their Safari checks are still owed. BMad HQ records them. This retro does not change their status.
- **Unfinished (`pending_tickets`):** none on main. Story 6.11 is **not in main's `tickets.toml`**: PR #84 adds entry 11 and E06-REQ-28 onward, and PR #84 is **open** (`gh api .../pulls/84`: `state: open, merged: false`). BMad HQ's brief listed #84 as merged. The GitHub record says otherwise, and this retro follows the record. PR #84's body says the hiring manager merges it after the Safari checks.
- **Refinement:** PR #58 (`5389208`).
- **Ranges.** Every story merged by PR from its own branch after merging main, so each range is `<merge>^1..<merge>` (`git_evidence.py`). Merges from main into a branch drop out. "Code" leaves out `_bmad*`, the lockfile and migration snapshots.

| Story | Range | Commits (non-merge) | Merges (measured) | Files (code) | Lines added (code) |
| --- | --- | --- | --- | --- | --- |
| 6.1 | `0ded03d^1..0ded03d` | 4 (2) | 2 (1) | 4 | 165 |
| 6.10 | `cf16543^1..cf16543` | 5 (2) | 3 (1) | 8 | 395 |
| 6.5 | `6aa89a5^1..6aa89a5` | 5 (2) | 3 (1) | 19 | 812 |
| 6.6 | `95096fb^1..95096fb` | 7 (2) | 5 (1) | 20 | 1,557 |
| e2e fix | `affbf2a^1..affbf2a` | 2 (1) | 1 (1) | 2 | 2 |
| 6.8 | `7c789fa^1..7c789fa` | 7 (3) | 4 (1) | 11 | 1,122 |
| 6.9 | `1b2ed86^1..1b2ed86` | 3 (1) | 2 (1) | 13 | 420 |
| 6.7 | `6ec6a13^1..6ec6a13` | 6 (3) | 3 (1) | 19 | 1,714 |
| 6.11 (open PR) | `origin/main..origin/claude/epic-6-story-11-remove-applicant` | 8 | 5 | 30 | 1,674 |

  Stories 6.2 to 6.4 were built and closed before the epic was refined (PR #58). Their plans hold their preview records. This retro checks only their follow-through (see Previous-retro follow-through), not their diffs.
- **`tickets.py trace`:** not clean.
  - Uncovered: E06-REQ-22 and 23, which are dropped by the hiring manager. This is expected.
  - Dangling covers: 6.1 covers E01-REQ-09 and 11. These are Epic 1 ids, so this epic's trace cannot resolve them. 6.7 covers E06-REQ-15a, which the epic declares but trace does not parse as an id (F-S2).
  - Missing context: plans 6.2, 6.3, 6.4 and 6.7 name context files that trace cannot find under those paths (F-S4).
  - No OKRs are declared. No invariant is dangling.
- **Evidence inventory:**
  - **Read:** the epic file, `tickets.toml`, the 10 story files' frontmatter and requirements, and all 10 plans in full for 6.1 and 6.5 to 6.10. That includes intent, Design Notes, Implementation Notes, Review Triage Logs, the orchestrator's independent reviews and Verification. Also read: PR descriptions #60, #67, #83 and #84, the PR states of every PR in the brief, the Epic 5 and Epic 2 retrospectives, `_bmad-output/deferred-work.md`, and PR #84's branch diff and plan.
  - **Code review:** the full multi-reviewer `bmad-review` was **not** run over the epic diff. Each story already had its builder's quick review, and BMad HQ's orchestrator ran an independent review per story (full for 6.1, 6.7, 6.8/6.9 and 6.11, quick for 6.5 and 6.6), recorded in the plans. This run re-checked a narrow set of seams by reading the code: purge vs export table coverage, purge vs safeguards, and the e2e shared database. The scope is **narrowed** to those seams and the full e2e run below.
  - **Re-run here:** typecheck, lint, `npx vitest run`, and the **full** `npx playwright test` (see Behavior verification).
  - **Run folders in the epic folder:** none. **Companions:** not needed for any finding.
  - **Session logs:** not available to this run. Process findings come from the plans, the commits, the PRs, and facts BMad HQ's orchestrator passed in its brief. Those facts are marked **(orchestrator brief)** wherever no file shows them.
  - **Previous retrospective:** [Epic 5's](../epic-candidate-messages/epic-candidate-messages-retrospective.md) (the epic before this one in `status` order).

## Findings

Each finding has two dispositions: what to do about this instance (**fix now**, **defer**, **accept**, or **left to the UX review**) and what would prevent the next one.

Provenance: **Retro** means this run's own reading or test run. **Story review** means the builder's in-session review log. **HQ review** means the orchestrator's independent review recorded in the plan.

### Spec-to-implementation reconciliation

| # | Finding | Source | Disposition | Prevention |
| --- | --- | --- | --- | --- |
| F-S1 | **Scope changed three times mid-epic, and the files kept up.** (1) The hiring manager narrowed the minors checklist to the background check. (2) The hiring manager dropped the ministerial duties record (E06-REQ-22, 23). (3) The hiring manager added story 6.11. Changes 1 and 2 are in the epic Notes, 6.5's Plan Change Log and `tickets.toml`. Change 3 is only on PR #84's branch, because the PR is not merged. | Epic Notes; 6.5 plan Plan Change Log; PR #84 diff (epic file +15 lines, `tickets.toml` entry 11); orchestrator brief | **Accept** 1 and 2. For 3: reconcile on merge (A6). | Keep recording scope changes in the epic Notes in the same change, as was done here. |
| F-S2 | **E06-REQ-15a is not a traceable id.** The epic declares it and 6.7 covers it, but `tickets.py trace` reports it as dangling. 6.1's E01 covers are also dangling, because they are another epic's ids. | `tickets.py trace` `dangling_covers` | **Fix** (docs, A7): renumber 15a to the next free E06 id after 6.11's. Record 6.1's Epic 1 ids as cross-epic in its entry notes. | Number new requirements with integers only. |
| F-S3 | **The epic file has stale and missing lines.** (a) Boundaries says "Correcting a logged contact stays out (pending the hiring manager's product decision, Epic 5)". Epic 5's retro records the hiring manager's answer on 2026-12-15 (Q2: correction allowed, story 5.5, E05-REQ-47..49). BMad HQ's brief still calls it pending, so the two records disagree (Open question Q6). (b) The Story Coverage Matrix leaves out 6.2 to 6.4. (c) 6.10's plan frontmatter still lists the chained-retry window under `deferred:`, but its triage log and PR #60 say it was patched (the window now counts from `created_at`). (d) 6.6's plan Tasks and Auto Run Result still say migration 0023. The file is 0024. | Epic file Boundaries and matrix; Epic 5 retro Open questions Q2; 6.10 plan frontmatter vs Review Triage Log; 6.6 plan Tasks vs last line | **Fix** (a), (b) and (c) (docs, A7). **Accept** (d): 6.6 is done, and its last line records the renumber. | Whoever renumbers or patches a deferred item updates the frontmatter in the same commit. |
| F-S4 | Plans 6.2, 6.3, 6.4 and 6.7 cite context paths that trace cannot resolve. One example: 6.7 cites 6.6's plan by a path with the epic folder repeated. | `tickets.py trace` `missing_context` | **Accept**. The files exist, and the builders read them. | — |

### Diff-scope review (seams between stories)

| # | Finding | Source | Disposition | Prevention |
| --- | --- | --- | --- | --- |
| F-R1 | **The full e2e suite on main is red again, in one spec.** `users.spec.ts:117` fails in strict mode because two links are named "Ivan Interviewer". Story 6.6's `records.spec.ts` (`5e47d04`, line 76) creates a second user with that name (`ivan.records@example.org`). `records.spec` runs before `users.spec` in a full run, so the collision appears only in a full run. PR #67 fixed the two collisions Epic 5's retro found, but it ran only three specs, so it missed this one. | Retro: full e2e 28 passed, 1 failed (log below); `git log -S"Ivan Interviewer" -- tests/e2e/records.spec.ts` → `5e47d04`; PR #67 body | **Fix now** (A1, tests only): give records.spec's interviewer a unique name. | A2: run the full suite in CI, plus a guard against shared names. |
| F-R2 | **Two e2e failures reached main from Epic 6 (fixed in #67).** (a) 6.10 moved the retry window to `created_at` after its review, but its e2e still backdated only `updated_at`. (b) `safeguards.spec` reused the role title "Children's Ministry Director", which collided with `typography.spec`. The cause: builders ran only their own specs, never the full suite, and CI does not run Playwright. | PR #67 body; PR #60 body ("From review: the window counts from the message's creation"); Epic 5 retro F-P8; orchestrator brief | **Accept** (fixed). F-R1 shows the cause is still live. | A2. |
| F-R3 | **The purge and the export each keep their own list of applicant tables.** Each list has a guard test built from the foreign-key graph in `pg_constraint`. The purge guard caught #55's committee tables on merge (6.7 Implementation Notes), and the export guard is mutation-checked (6.8 Implementation Notes). `safeguard_check`, `legal_hold`, `committee_feedback` and `application_vote` are in both lists. | `src/hiring/purge.ts` `PURGE_HANDLED_TABLES`; `src/records/candidate-export.ts` lines 14-22, 62-65; plans 6.7 and 6.8 | **Accept**. The two lists are deliberate, and both are guarded. | Any new applicant table must pass both guards. The guards enforce this. |
| F-R4 | **`purge_failure` and `storage_deletion` have no foreign key by design**, so neither guard sees them. Both hold bookkeeping only: application ids and storage keys, with no applicant content. The purge deletes `purge_failure` rows with their application. | 6.7 plan Full review finding 1; PR #83 Migration section | **Accept**. | — |
| F-R5 | **Robustness gaps in the purge were found only by the independent full review.** Three were important: failing applications could fill every batch, failures and skips did not show on /records, and the file queue drained only 500 a day. The builder's quick review found a different medium issue (share links of ended empty roles). All were fixed before PR #83 opened. | 6.7 plan Review Triage Log (both passes) | **Accept** (fixed). | A3: keep the independent full review for anything that deletes or exports personal data. |
| F-R6 | **Two personal-data leaks or gaps were caught by the independent reviews before merge.** 6.8/6.9: a role-wide hold's free-text reason went into every candidate's `record.json` and could name other people. 6.11: an archived applicant's links stayed live, and an import could silently join an archived person. 6.5 also had one important finding: the checklist could be edited after Hired. | 6.8 plan "Independent full review"; 6.5 plan "Independent quick review"; PR #84 Review section; orchestrator brief | **Accept** (fixed before each PR opened). | A3. |
| F-R7 | **Deferred bugs and test gaps (not UI):** (a) an R2 body opened just before a cancelled download is not cancelled; (b) no test proves the export reads lazily; (c) no test of two concurrent holds (a unique partial index backs it up); (d) `candidates.test.ts` is flaky when a random uuid contains "555", because the test's phone numbers contain "555"; (e) the whole-system export has not been timed at real size on Workers; (f) no ZIP64, so the export breaks over 4 GB. | 6.8 plan nits (deferred); 6.6 plan nit (deferred); PR #84 Tests section; 6.9 plan Review Triage Log; orchestrator brief | **Fix** (a) to (d) (A4). Measure (e) in the launch check (A5). **Accept** (f): it is far above the church's scale. | — |
| F-R8 | **UI items deferred by the reviews:** purge dates shown as UTC days, which can read one day later than Central time; candidate holds on /records not linked to the profile; the safeguard Complete badge not optimistic; the wording of the redacted-message text at 23 hours; 6.11's stage-removal refusal counting archived candidates (on the PR branch). | 6.6 plan Implementation Notes and nits; 6.5 plan nit; 6.10 plan triage (low, rejected); PR #84 plan deferred | **Left to the UX review** (BMad HQ constraint). Not action items. | — |

**Seams checked and clean** (by this run, against the code or the plans):
- The minors gate runs inside `setOutcomeTx` after the role and application locks. A checklist change and a hire serialize. Both the builder (rejected as false) and the orchestrator (5-round race test added) checked this.
- 6.7 reuses 6.6's `effectivePurgeDateSql` and `isHeldSql` only against unaliased tables, as 6.6's handover asked. The exact query is tested, including a hold placed mid-run.
- The candidate export holds a role hold's existence and date, but not its reason. The admin's `roles.json` holds the reason.
- Story 6.1's lock-wait test (`users-concurrent-demotion.test.ts`) now passes locally (854/854 below). Epic 5 retro F-P5 saw it fail locally.
- The audit log is never deleted. 6.3 revokes UPDATE and DELETE on `audit_event` from `hiring_app`, and the purge writes `record.purged` with counts only.

### Aggregate views

| View | Result | Source / scope |
| --- | --- | --- |
| Architecture delta | A new domain module, `src/records` (exports), is added to the lint rule that forbids domain → access imports. New job: `purge` through the existing job-token route pattern, with cron dispatch by string (`jobForCron`) and a test that reads `wrangler.jsonc`. Lint is clean. **Accept.** | 6.8 plan Code Map (`eslint.config.mjs`); 6.7 plan; `npm run lint`. **Narrowed:** no dependency-graph tool was run. |
| Duplication map | No duplicated delete logic. 6.11 reuses 6.7's `deleteApplicationDataTx` and `deletePersonIfEmptyTx`, and 6.9 reuses 6.8's `candidateRecordTx` and `candidateZipEntries`. The two table lists are intentional (F-R3). | Plans 6.7, 6.9; PR #84 body |
| Size growth | Largest new files: `src/hiring/purge.ts` 430, `src/records/candidate-export.ts` 339, `src/access/purge.ts` 247. Plans 6.6 and 6.7 carry `warnings: [oversized]`. Nothing needs splitting now. | `wc -l` on main `6ec6a13`; plan frontmatter |
| Pattern divergence | None that matters. Every path uses `withAccess`/`permissionFirst`, and every event is `noun.verb` with ids and counts only. One deliberate exception: export events are written before the stream (the bytes stream after commit). A stream that fails later leaves the event, and it is logged as `zip_stream.failed`. | 6.8 plan Design Notes and HQ review |

### Process

| # | Finding | Source | Disposition | Prevention |
| --- | --- | --- | --- | --- |
| F-P1 | **The builds ran in parallel in isolated worktrees, and the builders had no subagent tool.** Each builder's quick review ran in its own context: the same context that wrote the code. The orchestrator then ran independent reviews (6.5 quick: 1 important; 6.6 quick: none; 6.8/6.9 full: hold-reason leak; 6.7 full: 3 robustness gaps; 6.11 full: links live and import join; 6.1 full: nits only). Every important finding was fixed before its PR opened. | Each plan's Implementation Notes ("No subagent tool…"); the "Independent … review (orchestrator)" sections; orchestrator brief | **Accept** (it worked). It is a win: the second, independent pass found every important defect this epic had. | A3. |
| F-P2 | **Migration numbers churned four times** as other epics landed: 6.6 0023→0024, 6.7 0025→0026, 6.11 0026→0027. `drizzle-kit generate` names the new snapshot after the journal's entry count, so it **overwrote** an existing snapshot at least three times. Each time it was restored from git (6.5 and 6.7 Implementation Notes record two of them). A journal `when` ordering clash between 6.5 and 6.6 would have made Drizzle silently skip 0023. Main now has a journal guard test (PR #70, `tests/integration/migration-journal.test.ts`), but nothing checks that an existing snapshot is unchanged or that the `prevId` chain holds. | Plans 6.5, 6.6, 6.7 Implementation Notes; PR #83 Migration; PR #84 Migration; `7112db7`; orchestrator brief | **Fix** (A8): extend the guard to the snapshot chain. | Epic 2 retro A6 and Epic 5 A11 named the same problem. The guard is the durable fix. |
| F-P3 | **Builders ran only their own e2e specs.** Two failures reached main (F-R2), and a third is on main now (F-R1). CI does not run Playwright (README "In CI"). | F-R1, F-R2; Epic 5 retro F-P8 | **Fix** (A2). | — |
| F-P4 | **The container's browsers do not match Playwright.** Playwright 1.66 expects Chromium build 1259, but `/opt/pw-browsers` holds 1243. Each builder linked it through `PLAYWRIGHT_BROWSERS_PATH` (or an `executablePath` config) and did not commit it. WebKit is not installed, so no agent ran a Safari check. All Safari checks are person steps. | Plans 6.5, 6.6, 6.8, 6.10 Implementation Notes; PR #60 "Safari" | **Fix** (docs, A9). | — |
| F-P5 | **The preview checks are recorded promptly for the merged stories.** 6.5, 6.6, 6.8 and 6.9 each have a dated Safari record in their plan, and 6.1 was accepted without UI. 6.7 and 6.10 still owe theirs. | Plans' Implementation Notes | — (win; A5 for the remaining checks) | — |
| F-P6 | **The orchestrator brief was wrong about one merge:** it listed #84 as merged, and it is open. | `gh api repos/.../pulls/84` | **Accept** (this retro follows the record). | Copy PR states from `gh` output (Epic 5 retro F-P3 made the same point). |

## Behavior verification

This run re-ran the checks on `claude/epic-6-retrospective` (= main `6ec6a13`) against local Postgres 16:
- `npx tsc --noEmit` and `npm run lint`: clean.
- `npx vitest run`: 58 files, **854 passed** (854). This includes `migration-journal.test.ts`, `purge.test.ts`, `candidate-export.test.ts`, `system-export.test.ts`, `safeguards.test.ts`, `legal-holds.test.ts` and `users-concurrent-demotion.test.ts`. One pg warning was printed: "Calling client.query() when the client is already executing a query". This run did not trace its source.
- `npx playwright test --trace off` (full suite, Chromium 1243 linked as 1259): 29 tests, **28 passed, 1 failed**. The failure is `users.spec.ts:117` (F-R1). The other Epic 6 specs passed in the full run: `safeguards`, `records`, `export` and `messages`.

The deployed preview was **not exercised by this run**. Deployed evidence is the hiring manager's Safari record in plans 6.5, 6.6, 6.8 and 6.9. The purge cannot run on the preview before `PURGE_STARTS_ON` (2027-02-01), so no purge has ever run against deployed data (Open question Q1).

## Previous-retro follow-through

From [Epic 5's retrospective](../epic-candidate-messages/epic-candidate-messages-retrospective.md) Action items:

| Item (owner) | Landed? | Evidence |
| --- | --- | --- |
| A1 Story 5.5, Message-rule hardening (PO, Dev) | **Not checked here.** It is an Epic 5 story. | `tickets.py status` (Epic 5) |
| A2 Confirm PRD D11 (HM) | **Done** before this epic. | Epic 5 retro |
| A3 Epic 4: step emails with the staff sender (Epic 4 owner) | **No evidence found** in Epic 6's diffs. | — |
| A4 Epic 6 purge deletes `message` and `logged_contact` before `application`; decide `logged_by` on user removal (Epic 6 owner) | **First half done:** the delete order lists `message` and `logged_contact` before `application`. **`logged_by` on user removal: no evidence found.** Epic 6 deletes no users. | 6.7 plan Design Notes "Delete order"; PR #83 |
| A5 Spec reconciliation for Epic 5 (PO) | Done at Epic 5's close. | Epic 5 retro Closure |
| A6 Local checks without hand-set role options (Dev; deferred) | **Partly moot:** 6.1's lock-wait test now passes locally. | Behavior verification above |
| A7 Record preview checks for 5.1–5.4 (HM, HQ) | **Done.** | PR #82 (`0f99428`, "Stories 5.2-5.4: record preview checks, mark done") |
| A8 Split `messages-card.tsx` (Dev) | **No evidence found.** 6.10 added to the card. | 6.10 plan Code Map |
| A9 Fix two e2e specs (dropped; fixed by #67) | **Done.** One more collision is open now (F-R1). | PR #67 |

The Epic 2 items that Epic 6 owned all landed: 6.2 (CI migrations, PRs #23 to #25), 6.3 (launch check, PRs #29, #30, #64) and 6.4 (import hardening, PR #26). Their plans hold the dated records.

## Action items

**Owners:** **HM** is the hiring manager, **Dev** is the developer (Amelia, `bmad-agent-dev`) through the build loop, **PO** is Sofia (`bmad-agent-po`), **HQ** is BMad HQ (the orchestrator).

Every item is **proposed**. The retro applied none of them. Following BMad HQ's constraint, every item is a fix, a test or CI guard, or a doc update. No new UI features are proposed.

| # | Action | Owner | When | Source |
| --- | --- | --- | --- | --- |
| A1 | **Fix the e2e name collision:** give `records.spec.ts`'s interviewer a unique name (for example "Ivan Records"). Then run the **full** suite. Tests only. | Dev | Next PR | F-R1 |
| A2 | **Stop collisions and partial runs:** (a) add a Playwright job to CI (Chromium, its own database) that runs the full suite on every PR. (b) Until then, any PR that edits `tests/e2e/` runs the full suite locally and says so in its body. (c) Add a test that scans `tests/e2e/*.spec.ts` and fails when two specs use the same role title or user name. | Dev builds; HQ enforces (b) | (b) now; (a) and (c) next test-touching PR | F-R1, F-R2, F-P3 |
| A3 | **Keep the independent review:** for any story that deletes, exports or exposes personal data, the orchestrator runs a full independent review in a fresh context before the PR opens, even when the builder's own review is clean. | HQ | Ongoing | F-P1, F-R5, F-R6 |
| A4 | **Deferred bug fixes and tests:** (a) cancel an opened R2 body when the export stream is cancelled; (b) add a test proving the export reads files lazily; (c) add a concurrent-hold test (two places at once, exactly one succeeds); (d) fix the flaky `candidates.test.ts` by building ids that cannot contain the test's "555" digits, or by asserting without substring matches. | Dev | (d) now; (a) to (c) with the next change to exports or holds | F-R7 |
| A5 | **Owed person steps:** Safari checks for 6.7 (/records last-run line; both crons in the preview's Cron Triggers) and 6.10 (Send again checkbox enables and disables), and 6.11's four checks before its merge. Record each in its plan. Then Sofia closes 6.7, 6.10 and 6.11. Add to the launch-check record: one timed whole-system export on the preview at realistic size (F-R7 e). | HM runs; HQ records; PO closes | Before the epic closes | F-P5, F-R7 |
| A6 | **On PR #84's merge:** reconcile the epic file and coverage matrix for 6.11 (E06-REQ-28 onward, as the PR adds). Re-run `tickets.py trace`. | PO | When #84 merges | F-S1 |
| A7 | **Spec reconciliation (docs):** renumber E06-REQ-15a to an integer id, and note 6.1's E01 covers as cross-epic (F-S2). Add 6.2–6.4 to the Story Coverage Matrix. Update the Boundaries line on logged-contact correction to match the current decision (Q6). Clear 6.10's stale `deferred:` frontmatter at its close (F-S3). | PO | At epic close | F-S2, F-S3 |
| A8 | **Migration guard:** extend `migration-journal.test.ts` so it also checks that each `NNNN_snapshot.json` `prevId` equals the previous snapshot's `id`. It already checks `when` order and that every entry has a snapshot. An overwritten snapshot breaks the chain, so this check catches it. Add a README step: after `drizzle-kit generate`, `git status db/migrations/meta` must show one new snapshot and no modified one. | Dev | Next PR that adds a migration | F-P2 |
| A9 | **Docs for the e2e browser:** document in the README's local development section how to run Playwright when the installed Chromium build is older (the `PLAYWRIGHT_BROWSERS_PATH` symlink folder), and that WebKit is not available to agents, so Safari checks stay person steps. | Dev | Next docs PR | F-P4 |

**Left to the UX review** (not action items, per BMad HQ): UTC-day purge dates; linking candidate holds on /records to the profile; an optimistic safeguard badge; the redacted-message wording; how 6.11's stage-removal refusal shows archived candidates (F-R8).

## Decision records

These decisions pass the test (hard to reverse, surprising without context, a real trade-off, and not already in an AD). The run is headless, so they are **proposed only**. No ADR file was written.

1. **The purge deletes each application in its own transaction, locking role, then application, then person, and re-checks due and held under the lock. A hold placed mid-run wins.** 6.7 plan Design Notes and Full review; `6ec6a13`; E06-REQ-08, 11, 12; INV-6.
2. **Stored files are deleted after commit through a `storage_deletion` queue that the next run retries, not inside the database transaction.** 6.7 plan; PR #83; E06-REQ-13, 15a.
3. **The candidate export writes its audit event before streaming, and streams the bytes after commit, so no transaction stays open on a slow download.** 6.8 plan Design Notes; `7c789fa`; E06-REQ-20; INV-9.
4. **A candidate export shows only that a role hold exists, never its reason; the reason appears only in the admin's whole-system export.** 6.8 plan HQ review; E06-REQ-17; INV-7.
5. **The 23-hour safe-retry window counts from the message's creation, not its last attempt.** 6.10 plan Review Triage Log; PR #60. The plan gives the reason: Resend's 24-hour key window, conservatively read.

Proposed location: `docs/decisions/adr-<slug>.md`. The hiring manager or HQ decides which, if any, to write.

## Acceptance verdict

**Verdict: accepted-with-open-items** (criteria **declared**). This is a machine verdict, with no human decision yet. In plain words: **accepted pending the Safari checks** for 6.7 and 6.10, and pending PR #84 (6.11), which is not merged.

On main, no ticket is unfinished (`pending_tickets` is empty; 6.7 and 6.10 are `built`). Story 6.11 is not in main's ticket tree, so it does not force a rejection. Still, it is listed here as an open item, because the hiring manager added it to this epic.

| Done when | Met? | Evidence |
| --- | --- | --- |
| A minors role cannot be marked hired until the background check is Cleared (integration test and a preview check). | **Yes** | `safeguards.test.ts`; 6.5 plan preview record (Safari, 2026-12-15) |
| On the preview, a past-due test application is gone after the daily run, a held one is not, and the log shows `record.purged` with counts only. | **Tested, not yet observable on the preview.** `purge.test.ts` covers every case. The preview cannot purge before `PURGE_STARTS_ON` (2027-02-01). | `purge.test.ts`; PR #83 person steps; Q1 |
| An exported candidate ZIP opens on the hiring manager's Mac and holds the record and every document. | **Yes** | 6.8 plan preview record (ZIP opened in Finder) |
| Tests show interviewers refused every hold, export and checklist change, each refusal recorded. | **Yes** | `legal-holds.test.ts`, `candidate-export.test.ts`, `system-export.test.ts`, `safeguards.test.ts` (854/854 here) |

Invariants:
- INV-1: met. Every new read and change goes through `withAccess`.
- INV-6: built and tested. The period is a placeholder pending OQ-4 (Q2).
- INV-7: met. There are candidate and whole-system exports, and the whole-system export's real-size timing is owed (A5).
- INV-9: met. There is one event per hold, purge, export and checklist change, with details of ids, enums and counts only.

Open items: A1 (main's e2e red in one spec), A5, A6 and Q1 to Q2. If BMad HQ reads Done-when item 2 as binding before closure, the verdict becomes **rejected** until 2027-02-01. That call belongs to a human (Q1).

## Open questions

These are for BMad HQ and the hiring manager. Each comes with a recommendation. None was asked during this run.

- **Q1 (personal data; Done when):** The preview purge check cannot happen before 2027-02-01. **Recommendation:** accept the integration tests as the evidence for closing the epic. Make the preview observation a dated person step on or after 2027-02-01. Do **not** add an early-run override, because the preview will hold real applicant data after launch.
- **Q2 (personal data; OQ-4):** The one-year period is a placeholder until the church's employment lawyer answers. **Recommendation:** get the answer before 2027-02-01. If none comes, move `PURGE_STARTS_ON` later rather than purge on a placeholder period.
- **Q3 (personal data):** Role-hold reasons are left out of candidate exports but kept in the admin's whole-system export. **Recommendation:** keep it this way, since a subject-access export should not name other people.
- **Q4 (purpose and personal data; PR #84):** The public form joins an applicant to an archived person and keeps them hidden (the spam case), while imports and hand-adds are refused. **Recommendation:** confirm this in the 6.11 Safari review before merging.
- **Q5 (UX):** The items in F-R8 are left to Sally's UX review. **Recommendation:** pass that list to the review.
- **Q6 (purpose):** Is logged-contact correction decided? Epic 5's retro records the hiring manager's answer on 2026-12-15 (correction allowed, story 5.5). BMad HQ's brief says it is still pending. **Recommendation:** treat the Epic 5 record as current, unless the hiring manager says otherwise, and update this epic's Boundaries line (A7).

## Assumptions

Headless run. Every choice below was made without the user:
- The epic came from the invocation: `-H _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards`, resolved with `tickets.py status <folder>`.
- `pending_tickets` was empty on main, and no confirmation was needed. Stories 6.7 and 6.10 are at `built`, and their statuses were not changed.
- Story 6.11 was treated as **open work outside main's tree**, because PR #84 is open. This contradicts the brief, and the GitHub record was followed.
- The machine verdict **accepted-with-open-items** was rendered with no human decision. Done-when item 2 was judged "tested, not yet observable", not "failed" (Q1).
- The previous retrospective was taken as Epic 5's, following the `status` epic order.
- The independent review results come from the plans and the orchestrator brief. The full multi-reviewer `bmad-review` was not re-run (the scope is narrowed).
- BMad HQ's mid-run constraint was applied: no new UI features, and UI items left to the UX review.
- All action items (A1 to A9) and decision records (1 to 5) are proposals.
- This document is the run's only write. No ticket, plan, story or epic file was edited.

## Addendum, 2026-12-16: stories 6.10 and 6.11, and the un-archive fix (headless, for BMad HQ)

- **6.11 merged.** The retro above records PR #84 as open. It merged as `de0b3e7` at 16:16:27Z, 81 seconds before this retro's own PR (#85), straight after 6.7 (#83) and with no conflict commit on main. Its migration became `0027_archive` after two renumbers; the 6.11 plan still says 0026 in two places. It was built on top of 6.7's branch, so it had to re-merge and renumber each time 6.7 changed.
- **6.10** is unchanged since the retro: merged in #60, e2e fix in #67, status **built**.
- **Un-archive on a new application (Q4)** shipped in PR #89 (`3beab48`): a new application from an archived person's email un-archives them and writes an `unarchived` history entry (E06-REQ-38). PR #89 also did A1, A6 and A9.
- **Action items since the retro:** done: A1, A3, A6, A9, and A2(b) mostly. Partly: A7 (E06-REQ-15a is not renumbered; 6.10's stale `deferred:` header remains). Not done: A2(a) Playwright in CI, A2(c) duplicate-name guard, A4(d) flaky `candidates.test.ts`, A5 Safari checks, A8 snapshot-chain guard. The open code items go to the cleanup batch session (see the [Epic 7 retrospective](../epic-ux-overhaul/epic-ux-overhaul-retrospective.md), A2).
- **Status:** 6.7, 6.10 and 6.11 stay **built**. Their Safari checks, and the check for the un-archive fix, are still owed (see [docs/checklists/safari-iphone-checks.md](../../../../docs/checklists/safari-iphone-checks.md)). The 6.7 purge-run check can only be done on or after 2027-02-01 (Q1). The 6.10 check needs a message stuck on "Sending" for 23 hours, which the hiring manager cannot create alone.
- **Process lesson:** a retro opened in parallel with the PRs it reviews can record them in the wrong state. Check PR states at the time of writing, as this addendum does. The verdict above is unchanged.
