---
epic: epic-committee-review-and-decisions
date: 2026-12-15
verdict: accepted-with-open-items
criteria: declared
headless: true
---

# Retrospective: Committee review and decisions (Epic 3)

## Epic summary

**Epic:** [Committee review and decisions](epic-committee-review-and-decisions.md) — writeups, AI drafts, private review links for committee and consistory, and recorded feedback and votes.

**Tickets, in build order** (`tickets.py status`):

| # | Story | Status | State | PR (merge commit) | Plan baseline |
| --- | --- | --- | --- | --- | --- |
| 3.1 | [Write up a candidate](tickets/story-write-up-a-candidate.md) | done | done | #40 (`9ccbc53`) | `0fe6050` |
| 3.2 | [Draft the writeup with AI](tickets/story-draft-the-writeup-with-ai.md) | done | done | #48 (`e7d9cd9`) | `1d18c72` |
| 3.3 | [Share candidates by private link](tickets/story-share-candidates-by-private-link.md) | built | review | #52 (`1294824`) | `5087d59` |
| 3.4 | [Committee feedback and both votes](tickets/story-committee-feedback-and-both-votes.md) | built | review | #55 (`68abf1b`) | `59dcc76` |

A fix PR, #45 (`4561f5a`), removed a `node_modules` symlink that 3.1's PR had committed by mistake (see F-P1).

- **Still at `built`:** 3.3 and 3.4. Both wait on the hiring manager's Safari preview checks (see Action items A1, A2).
- **Unfinished (`pending_tickets`):** none. Every ticket is finished.
- **Diff ranges:** each story merged through one PR, so each range is the merge's first-parent diff, `<merge>^1..<merge>`. `git_evidence.py` ran on each: 3.1 21 commits, 3.2 13, 3.3 15, 3.4 18, #45 3. The largest churn in 3.1, 3.3 and 3.4 is migration snapshot files rewritten by renumbering (F-P2).

**Trace (`tickets.py trace`):** no uncovered requirement ids, no unmapped OKRs; OKR-3 maps to E03-REQ-35 in 3.3. `clean` is false for two bookkeeping reasons only:
- The plans of 3.2, 3.3 and 3.4 do not list the epic PRD in their context (`missing_context`).
- The 3.3 plan writes "E03-REQ-15 … E03-REQ-36" and the 3.4 plan "E03-REQ-37 … E03-REQ-50" as ranges, so the trace cannot see E03-REQ-16, 18, 21, 22, 24, 25, 30, 31, 34 (3.3) and E03-REQ-38, 40, 44, 48 (3.4) by literal id (F-S1). The story files list them.

**Evidence inventory:**

| Evidence | Available | Notes |
| --- | --- | --- |
| Epic file, PRD, architecture (threat model T1–T18, AD-24–AD-32) | yes | PRD v1.1.0; architecture had an independent review (I1–I10) |
| Story files and plans with Review Triage Logs | yes | 3.1: 6 findings; 3.2: 5; 3.3: 26 over two passes; 3.4: 5 |
| Commits and PR merges | yes | ranges above |
| CI runs | yes | CI applied 0014 (run 49452754285), 0023 (run 49537762665); deploys passed |
| Hiring manager preview checks | partly | 3.1 and 3.2 passed in Safari (recorded in their plans); 3.3 and 3.4 not yet |
| Launch check item 10 (AI drafting) | yes | **Passed** 2026-12-15, [launch-check record](../../../../docs/launch-check/launch-check-record.md) |
| Run folders (`<type>-*/`) | none besides PRD and architecture | no gate or test-run folders |
| Session logs | this coordinating session only | the build subagents' transcripts were not kept; process lessons come from this session and the plans |

## Findings

Two sub-agents produced the evidence, read-only, against `origin/main` at `95096fb`. One derived the aggregate views across the four merge diffs. The other ran the `bmad-review` lenses (adversarial, edge case, verification gap) and weighted the boundaries between stories. I re-checked F-R1, F-R3 and F-A8 against the code before routing them. Findings already fixed in the plans' Review Triage Logs are left out.

**Dispositions:** *fix now* becomes an action item. *Defer* keeps enough context to act on later. *Accept* records the deviation so later retros stop flagging it.

### Cross-story review (bmad-review lenses)

| # | Finding | Source | Severity | Disposition | Lesson |
| --- | --- | --- | --- | --- | --- |
| F-R1 | Assessment result files (DISC, MBTI and similar, story 4.4) are attached as ordinary application documents. So a link holder can see and open them on the review page, and Draft with AI sends their text to Anthropic. E03-REQ-27 says "the documents", so the code follows the letter of the spec. Epic 4's PRD left the question open: "Share-link pages may show step submissions later; no change here." No test covers it. | `src/hiring/steps.ts:315-322` (`attachResultFilesTx`); `src/hiring/share-links.ts:520-524` (`reviewCandidateTx`); `src/hiring/writeup-draft.ts:89-104`; E04 PRD boundary table line 134 | should-fix, needs a decision | defer to the hiring manager (Open question Q1, A3) | When two parallel epics touch the same data, write the decision into both epics, not "later" |
| F-R2 | A "Record hire…" offer stays open in client state. If another user corrects the consistory vote to Declined, confirming the old offer still records the hire, with the reason "Consistory vote: Approved". | `committee-card.tsx:79-80,110`; `src/hiring/moves.ts:183-200` | nit | defer (A6) | none |
| F-R3 | A first vote on a Hired application is refused, so the consistory vote cannot be entered after a hire is recorded. E03-REQ-49 refuses only Declined and Withdrew. The README records this as intended. | `src/hiring/committee.ts:358`; README line 102 | nit | accept; ask the hiring manager (Open question Q3) | none |
| F-R4 | Refusals on the new staff paths (writeup, feedback, votes) record the raw `applicationId` in `audit_event.record_id` before the UUID check. 3.3 fixed this class for link paths only. Exploiting it needs a signed-in user. | `src/access/committee.ts:48-51,85,130`; `src/access/writeups.ts:37-38,86-87` | nit | fix now (A4) | Apply a review fix to every path of the same shape, not only the reviewed story's |
| F-R5 | No test shows that committee feedback and votes stay out of the AI draft input. `writeup-draft.test.ts` predates 3.4 and seeds neither. The code is clean today: `draftInputTx` reads notes, documents, name, role and stage only. | `tests/integration/writeup-draft.test.ts:129-155` | should-fix (small) | fix now (A4) | When a story adds data, test that the earlier stories' outward paths still exclude it |
| F-R6 | History wording is tested end to end for 2 of the epic's 7 history kinds. | `tests/e2e/writeup.spec.ts`, `tests/e2e/committee.spec.ts` | nit | defer (A6) | none |

**Checked and clean:**
- **Link holders' view.** They see name, role title, the four writeup texts and documents, nothing else. `review.test.ts:236-238` pins the keys.
- **AI input.** Excludes feedback, votes, writeup, history and contact details. Failures log only an error code.
- **History kinds.** All seven are written, mapped and rendered.
- **Recording a hire.** It does not touch links. Filled and Closed revoke them in the same transaction as the close-out.
- **Locking.** Lock order is role, then link, then application. No deadlock path was found.
- **Audit details, history and logs.** They carry ids, enums, counts and dates only.
- **Database grants.** Every new path runs under `hiring_app`, and `audit-permanent.test.ts:96-118` checks the grants.

### Aggregate views

| # | View | Finding | Source | Severity | Disposition |
| --- | --- | --- | --- | --- | --- |
| F-A1 | Size | `src/hiring/share-links.ts` (587 lines, all new) mixes staff link management, link-holder reads, throttling and an audit-log metric. It is the strongest split candidate. `committee-card.tsx` (543) holds four components. No other file is a god-file. | `wc -l`; `git_evidence.py` | should-fix | defer (A5) |
| F-A2 | Duplication | The token and hash helpers in `core/review-session.ts:42-73` repeat Epic 4's `hiring/applicant-links.ts:20-37`. `toBase64Url` now exists 3 times (`review-session.ts`, `file-link.ts:48`, `job-token.ts:23`). | as cited | should-fix | defer (A5) |
| F-A3 | Duplication | The share-link throttle (`share-links.ts:410-430`, `:559-587`) re-implements `hiring/intake.ts:101-175` on the same `intake_attempt` table. | as cited | should-fix | defer (A5) |
| F-A4 | Duplication | `src/http/client-address.ts` groups IPv6 addresses by /64, but five inline `cf-connecting-ip` reads in `app/(apply)` do not. The two throttles therefore key addresses differently. | as cited | should-fix | defer (A5) |
| F-A5 | Architecture | `share-links.ts` reads the `audit_event` table to compute OKR-3. The architecture does not describe this. It is a deliberate plan choice ("no stored counter"). | `share-links.ts:270-281`; 3.3 plan Implementation Notes | fine | accept; reconcile the architecture (A7) |
| F-A6 | Spec | The architecture's access table still lists a `share_link.dead` refused event. The amended AD-28 and the code write none, and `review.test.ts:118-151` asserts that none is written. Unknown and dead tokens at `/r/open` leave only throttle rows, a narrowing of INV-9 that the review accepted. | arch AD-28; `review.test.ts:118-151` | spec to reconcile | accept the deviation; fix the architecture text (A7) |
| F-A7 | Verification | INV-3 (noindex) is tested at the config and metadata level only. No test inspects a real `/review` response's `X-Robots-Tag` or `Cache-Control`. | `next.config.ts:5`; `review.test.ts:517`; `not-indexed.test.ts` | should-fix (small) | defer (A6) |
| F-A8 | Spec | Done when asks for the OKR-3 count "next to the emailed-attachment count". The role page shows "Opened through a link: N" on the share-links card at all times, but the emailed-attachment count only in the close-out summary of an ended role. The two appear together only after a role ends. E03-REQ-35 itself is met. | `app/(staff)/roles/[roleId]/role-header.tsx:44-48`; `share-link-text.ts:3`; epic Done when | spec to reconcile | ask the hiring manager (Open question Q2, A7) |
| F-A9 | Migrations | 0014, 0018 and 0023 rely on 0009's default privileges, as the brief asks. Epic 6's 0022 adds an explicit GRANT as well. Both work, and the conventions differ. | `db/migrations/0022_role_safeguards.sql` | fine | accept |
| F-A10 | Architecture | The layering is clean: no `app/` file imports the schema, the database or the audit module, and `src/hiring` never imports `src/access`. `eslint` passes on all 47 epic-touched files. There are two accepted cross-cutting edges: `src/access/index.ts:4` imports `hiring/share-links` (the `withLinkAccess` seam), and `hiring/roles.ts:444` imports `./share-links` (close-out revokes links). | as cited | fine | accept |
| F-A11 | Spec | Behaviour nobody asked for, kept on purpose by the reviews or the plans: name and open throttles, at most 10 per address per link per hour; the viewer list capped at 50; feedback allowed on ended applications; one network retry in the AI adapter; Hired picks stay on links; interviewers see link viewer names; the Consistory move offered by matching the stage name "consistory vote" (`committee-card.tsx:27,196`). | 3.3 and 3.4 plans; as cited | fine | accept |

### Process and spec bookkeeping

| # | Finding | Source | Disposition | Lesson |
| --- | --- | --- | --- | --- |
| F-P1 | 3.1's PR committed a `node_modules` symlink created for a worktree. It broke `npm ci` on main until fix PR #45. | `9ccbc53`; `4561f5a`; `.gitignore` now `node_modules` | fixed | `.gitignore` now ignores the symlink too; worktrees stay outside the repo |
| F-P2 | Migration renumbering was the epic's largest source of churn. 3.1 was renumbered 0011→0014 over three merges, 3.3 0015→0018, and 3.4 0017→0023 over four. One near-miss: `drizzle-kit` treated main's highest snapshot as latest and generated a stray `0022_hesitant_titania`, which was removed by hand. | `git_evidence.py` snapshot churn; `a007046` | fixed each time | A guard test on the journal (Epic 4 retro A5, here A8) |
| F-P3 | Two e2e failures came from Epic 6 commits on main: `messages.spec.ts:155` (it filters on `created_at` but the test backdates `updated_at`) and `typography.spec.ts:194` (it collides with `safeguards.spec.ts` on the role name "Children's Ministry Director"). | e2e run on the #55 branch: 25 passed, 2 failed | external; passed to Epic 6 by BMad HQ | none for this epic |
| F-S1 | The 3.3 and 3.4 plans write requirement ids as ranges, so `tickets.py trace` cannot see 13 ids literally. The plans of 3.2-3.4 also leave out the epic PRD from their context. The story files list every id, and the trace finds no uncovered requirement. | `tickets.py trace` `plan_coverage` | spec bookkeeping (A9) | List ids literally in plans |
| F-S2 | The 3.4 plan's Implementation Notes still say migration `0020` (shipped as 0023) and that `churchDate` comes from `src/comms/model.ts` (it moved to `src/core/church-date.ts`). The 3.3 plan says `0015` (shipped as 0018). | 3.3 and 3.4 plans, Implementation Notes | spec bookkeeping (A9) | Update the plan's notes at the final renumber |

## Behavior verification

This run exercised no flow end to end itself. The runtime evidence comes from the builds and the hiring manager's checks:

- **Automated end to end (Chromium, built app, local Postgres):**
  - At the #55 head the full Playwright suite passed 25 of 27 tests. The 2 failures come from Epic 6 commits (F-P3).
  - Epic 3's specs all passed: `writeup.spec.ts`, `share-link.spec.ts` (at 375 px, including revoke, the dead page and a dead file link) and `committee.spec.ts`.
  - `npm test` passed 774 tests in 52 files. Integration tests run as `hiring_app`.
- **Deployed preview, hiring manager in Safari:**
  - **3.1:** passed 2026-12-15, recorded in the 3.1 plan.
  - **3.2:** passed 2026-12-15 with `ANTHROPIC_API_KEY` set, recorded in the 3.2 plan.
  - **3.3 and 3.4:** **not yet checked** (A1, A2). Done when bullets 1-3 name the iPhone and Safari flow, so these checks are what close them.
- **Not exercised:** a real iPhone, Cloudflare caching of the static `/r` page, and the Filled-kills-links path in e2e. Filled is covered by integration tests `review.test.ts:495` and `share-links.test.ts:163,180`.

## Previous-retro follow-through

Previous retrospective: [Epic 2, Candidate profiles and notes](../epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md).

| Item (owner) | Landed? | Evidence |
| --- | --- | --- |
| A1 CI migrations story, Epic 6 story 6.2 (PO, Dev, HM) | yes | `.github/workflows/deploy-preview.yml:66` sets `MIGRATE_APPLY: "true"`; CI applied this epic's 0014 and 0023 (runs 49452754285, 49537762665) |
| A2 Launch check story, Epic 6 story 6.3 (PO, HM, Dev) | yes | [docs/launch-check/launch-check-record.md](../../../../docs/launch-check/launch-check-record.md) exists; this epic added item 10 and it passed |
| A3 Import and text-search hardening, Epic 6 story 6.4 (PO, Dev) | yes | PR #26 (`63f6584`), commit `303c794` "honest import messages and permission-first routes (story 6.4)"; `d835018` marks 6.4 done |
| A4 Darker stage-number colour on the setup page (UX, Dev) | yes | `6e7f3c6` changes `app/(staff)/roles/[roleId]/setup/stage-editor.tsx` from `#8b8885` to `#6d6a66` in story 3.1 |
| A5 Confirm the deploy finished before a preview re-test; keep a Safari check for viewer or file changes (HM, BMad HQ) | partly | 3.1 and 3.2 Safari checks recorded after their deploys; 3.3 (viewer and file-link change) and 3.4 checks still owed |
| A6 Name the migration order in both plans when parallel stories add migrations (PO) | partly | Epic 3 Notes (line 161) record the rule "merge `origin/main` and renumber before each PR"; it named a method, not an order, because Epics 4, 5 and 6 built in parallel. Renumbering still cost many commits (F-P2) |
| A7 Spec reconciliation for story 2.6 (PO) | yes | done 2026-12-14 at the Epic 2 close, as that file records |

## Action items

**Owners:**
- **HM:** the hiring manager.
- **Dev:** Amelia (`bmad-agent-dev`) in the normal build loop.
- **PO:** Sofia (`bmad-agent-po`).
- **Arch:** Winston (`bmad-agent-architect`).
- **HQ:** BMad HQ.

Every item is **proposed**. Nothing here was applied by the retrospective.

| # | Action | Owner | Source |
| --- | --- | --- | --- |
| A1 | **Safari check for 3.3 on the preview:** (1) create a link for two test candidates; (2) open it on an iPhone, give a name, read the writeup and a PDF résumé; (3) the role page lists the viewer and "Opened through a link: 1"; (4) revoke the link, then the link, its pages and a document link show "This link no longer works"; (5) a new link dies when the role is marked Filled. Then Sofia marks 3.3 done. | HM; PO marks done | Done when 1, 3; previous retro A5 |
| A2 | **Safari check for 3.4 on the preview:** (1) add committee feedback (an interviewer sees no Add or Edit buttons); (2) record a committee Recommended vote: it shows on the profile and in the Votes column, and the offer opens the move dialog; (3) a consistory vote before the committee vote, or a future date, is refused; (4) correct a vote with a reason: both entries stay in History; (5) a consistory Approved vote offers Record hire. Then Sofia marks 3.4 done. | HM; PO marks done | Done when 2 |
| A3 | Decide whether assessment results go on share links and into AI drafts (Open question Q1). If not, filter documents referenced by `assessment_result` from `reviewCandidateTx` and `draftInputTx`, add a test, and update launch-check item 10's wording. | HM decides; Dev builds | F-R1 |
| A4 | Small hardening change: (a) UUID-check `applicationId` before `permissionFirst` on the writeup, feedback and vote paths; (b) an integration test that seeds feedback and votes and asserts the AI draft input excludes them. | Dev | F-R4, F-R5 |
| A5 | Refactor story, when share links are next touched: split `share-links.ts` (staff management, link-holder reads, throttle); share one token, hash and base64url helper with Epic 4; share one throttle helper with `intake.ts`; use `clientAddress` in `app/(apply)`. | PO tickets; Dev | F-A1–F-A4 |
| A6 | Test and edge backlog: a response-header test for `/review` noindex and no-store; history wording for the remaining 5 kinds; close a "Record hire…" offer when the vote it came from is no longer current. | Dev | F-A7, F-R6, F-R2 |
| A7 | **Spec reconciliation:** in the architecture, remove the `share_link.dead` event from the access table and record that OKR-3 is computed from the audit log. In the epic's Done when, reword the OKR-3 bullet to match the answer to Q2. | Arch; PO | F-A5, F-A6, F-A8 |
| A8 | Merge the migration-journal guard (Epic 4 retro A5). The test is written and passes on main, but this session could not push it: branch `claude/ci-journal-guard` is outside its allowed branches. | HQ | F-P2 |
| A9 | Plan bookkeeping, before 3.3 and 3.4 are marked done: correct the migration numbers and `churchDate` path in their Implementation Notes. From now on, list requirement ids literally and name the epic PRD in plan context. | PO | F-S1, F-S2 |

## Decision records

Headless run: these were **proposed only**. **Update 2026-12-15:** BMad HQ approved all five, and they were written to `docs/decisions/` in the hardening PR (`adr-share-link-token-in-fragment.md`, `adr-anthropic-adapter-seam.md`, `adr-votes-append-only.md`, `adr-share-link-throttle-on-intake-attempt.md`, `adr-okr3-from-audit-log.md`). A4 and A9 were applied in the same PR; A5–A7 went to `_bmad-output/deferred-work.md`. Each passed the test of being hard to reverse, surprising without context, and the result of a real trade-off.

| # | Proposed record | Plan; commit | Governs |
| --- | --- | --- | --- |
| D1 | `adr-share-link-token-in-fragment.md`. The share-link token lives in the URL fragment, never in a path or query. Only its SHA-256 is stored. A static `/r` page posts it to `/r/open`, with an Origin check, which sets short-path cookies. Why (from the plan and architecture): fragments never reach server logs, proxies or Referer headers, and a database leak yields no usable link. | 3.3 plan, arch AD-25–AD-28; `1294824` | INV-1, INV-2, INV-3, E03-REQ-15–E03-REQ-26 |
| D2 | `adr-anthropic-adapter-seam.md`. `@anthropic-ai/sdk` is imported only by `src/platform/ai.ts`, and a lint rule enforces this. No prompt or response text is logged or stored. Tests use `AI_DRAFT_TRANSPORT=fake`. Why: one place to audit what applicant text leaves the system (launch-check item 10). | 3.2 plan, arch AD-32; `e7d9cd9` | E03-REQ-54, E03-REQ-55 |
| D3 | `adr-votes-append-only.md`. Votes are append-only rows. A correction is a new row with a reason, and the newest row is current. The migration revokes UPDATE from `hiring_app`, and DELETE stays for the Epic 6 purge. Why: the vote trail is a governance record, and the purge needs DELETE. | 3.4 plan; `68abf1b` (migration 0023) | E03-REQ-44–E03-REQ-48 |
| D4 | `adr-share-link-throttle-on-intake-attempt.md`. Share-link throttling reuses Epic 4's `intake_attempt` table with three new kinds. It adds no new table. Why (from the plan): one throttle store with one purge. The coupling across epics is the surprising part. | 3.3 plan Implementation Notes; `1294824` | threat model rows on link guessing and flooding; E03-REQ-33 |
| D5 | `adr-okr3-from-audit-log.md`. The "Opened through a link" count is computed from allowed `review.candidate_viewed` audit events. No counter is stored. Why (from the plan): no second source of truth. It does mean the audit table is read for a product metric. | 3.3 plan Implementation Notes; `1294824` | OKR-3, E03-REQ-35 |

## Acceptance verdict

**Verdict: accepted-with-open-items** (criteria declared: Invariants, E03-REQ-01–E03-REQ-55, OKR-3, Done when).

**Evidence:**
- All four tickets are finished, and `pending_tickets` is empty.
- `tickets.py trace` finds no uncovered requirement and no unmapped OKR.
- INV-1, INV-2, INV-3 and INV-9 are shown by integration tests run as `hiring_app`, and by e2e for revoke and the dead file link.
- The audit-detail rule (AD-4) is tested in every story.
- OKR-3 is shown on the role page and covered by integration and e2e tests.
- 3.1 and 3.2 passed the hiring manager's Safari checks on the preview, and launch-check item 10 passed.
- No blocking finding stands.

**Open items that keep this from plain accepted:**
1. Done when bullets 1-3 name a deployed-preview flow on an iPhone in Safari. Automated tests show it in Chromium, but the hiring manager's checks for 3.3 and 3.4 have not run (A1, A2). If either check fails, this verdict should become **rejected** until it is fixed.
2. F-R1, assessment results on links and in AI drafts, waits on a personal-data decision (A3).
3. F-A8: the OKR-3 count and the emailed-attachment count appear together only after a role ends (A7).
4. Deferred hardening and refactor items A4-A6.

No human decision was taken in this run. The verdict rests on the evidence alone.

## Open questions

For the hiring manager, through BMad HQ:

- **Q1 (personal data).** Candidates' assessment result files (DISC, MBTI and similar, from the assessments step) are stored as ordinary documents. Today a committee member with a share link can open them, and Draft with AI sends their text to Anthropic. Should assessment results (a) stay as they are, (b) be left off share links but still used by Draft with AI, or (c) be left out of both? This answer changes A3 and the wording of launch-check item 10.
- **Q2 (UX).** Done when asked for the role page to show "Opened through a link" next to the emailed-attachment count. Today "Opened through a link: N" is always on the Share links card, but the emailed-attachment count appears only in the summary once a role is Filled or Closed. Is that enough, or should the attachment count also show while the role is open? This answer changes A7.
- **Q3 (usability).** If a hire is recorded before the consistory vote is entered, the app refuses to record that consistory vote afterwards. Corrections are still allowed. Is that what you want, or should a first vote be allowed on a Hired candidate so the record is complete?

Nothing else was left unresolved.

**Answers, 2026-12-15 (hiring manager, through BMad HQ):**
- **Q1:** (a), keep as built. Assessment results stay on share links and in Draft with AI. Recorded as a decision in `docs/decisions/adr-assessment-results-are-shared-documents.md` and as PRD decision Q9. F-R1 is accepted, not deferred, and A3 needs no code.
- **Q2:** show the emailed-attachment count beside "Opened through a link" at all times. Built in the follow-up PR; PRD decision Q10. F-A8 is resolved.
- **Q3:** allow a vote on a Hired application, marked "entered after the hire". Built in the follow-up PR with migration 0025; PRD decision Q11. F-R3 is resolved.
- **3.3:** the hiring manager's Safari checks all passed on 2026-12-15, and 3.3 is marked done. 3.4 waits on its checklist, which now includes the Q2 and Q3 steps.

## Assumptions

- Headless run, started by BMad HQ. The epic came from the invocation, `epic-committee-review-and-decisions`, resolved by folder to `_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/`.
- `pending_tickets` was empty, so no ticket forced a rejected verdict.
- No team discussion (headless).
- Phase 2's aggregate views and review lenses ran in two read-only sub-agents. The routed findings F-R1, F-R3 and F-A8 were re-checked against the code by this session. No cycle-detection tool was available, so the architecture delta used a manual import trace.
- Behaviour was not re-run in this retrospective. It relies on the e2e and integration runs at the #55 head and the hiring manager's recorded preview checks.
- Machine verdict **accepted-with-open-items**, rendered with no human decision. The Safari checks for 3.3 and 3.4 are open items, not a rejection, because automated end-to-end tests show the same flows. If a check fails, the verdict becomes rejected.
- Action items A1-A9 and decision records D1-D5 are proposals only. No ADR file was written.
