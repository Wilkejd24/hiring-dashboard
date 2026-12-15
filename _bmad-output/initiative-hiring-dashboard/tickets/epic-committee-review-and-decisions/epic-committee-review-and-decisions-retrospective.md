---
epic: epic-committee-review-and-decisions
date: 2026-12-15
verdict: PENDING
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

PENDING

## Behavior verification

PENDING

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

PENDING

## Decision records

PENDING

## Acceptance verdict

PENDING

## Open questions

PENDING

## Assumptions

- Headless run, started by BMad HQ. The epic came from the invocation, `epic-committee-review-and-decisions`, resolved by folder to `_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/`.
- `pending_tickets` was empty, so no ticket forced a rejected verdict.
- No team discussion (headless).
