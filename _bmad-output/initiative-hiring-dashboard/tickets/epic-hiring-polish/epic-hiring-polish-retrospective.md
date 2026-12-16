---
epic: epic-hiring-polish
date: 2026-12-16
verdict: accepted-with-open-items
criteria: declared
headless: true
---

# Retrospective: Epic 9, Hiring polish

Short headless retrospective, run by a worker session for BMad HQ. Evidence: the epic file, `tickets.toml`, the six story files, the five plans, PR bodies #110, #112, #120, #123, #126, #127, #128 and #130, and `git log --first-parent origin/main` at `61ec239`.

## Epic summary

| Ref | Story | PR (merge) | Migration | Status after this retro |
| --- | --- | --- | --- | --- |
| 9.1 | Not yet opened | #120 (`fd62ac4`) | `0030_first_opened` (was 0029, `b4a7084`) | built |
| 9.2 | Who moved them | #127 (`40e5910`) | none | built |
| 9.3 | A note on a move or rating | #128 (`9bee9aa`) | none | built |
| 9.4 | Undo window on messages | #123 (`f9fd55e`) | `0033_message_hold` (was 0031, then 0032: `217ea4e`, `0fa4fba`) | built |
| 9.5 | Delivery detail | #126 (`4c15370`) | `0036_message_delivery` (was 0034, `ba3a17e`) | built |
| 9.6 | Suggest the message for the stage | #130 (`61ec239`) | none | built |

- All six stories merged within about two hours (2026-12-15 22:53Z to 2026-12-16 00:47Z), interleaved with Epic 8.
- This run marked all six **built** with `tickets.py mark`. None is **done**: no story has a dated Safari or iPhone check yet. The hiring manager skipped those checks for now and records them later. The steps are in [docs/checklists/safari-iphone-checks.md](../../../../docs/checklists/safari-iphone-checks.md).
- Plans exist for every story except 9.5 (no `story-delivery-detail-plan.md` was committed; `mark` created a frontmatter-only plan).
- The full e2e suite on main was not re-run here.

## What went well

- Every story requirement is claimed by a merged PR. The epic's three open questions (E09-OQ-1..3) were answered before the build (#112).
- The high-risk story (9.4, the undo window) got a full review and 455 lines of integration tests (`message-hold.test.ts`), and its two deferrals are written down in the plan.
- Lane A's and lane D's `after` gates held: 9.2 merged after 8.1, and 9.6 after 9.3 and 9.4.
- Small stories stayed small: 9.2, 9.3 and 9.6 are each under 300 lines.

## What went wrong

| # | Finding | Source | Disposition |
| --- | --- | --- | --- |
| F1 | **Migration numbers collided with Epic 8's parallel lanes four times** (9.1 once, 9.4 twice, 9.5 once). Main now skips 0034. Stale numbers are left in the 9.1 plan (0029), README (`0031_message_hold`, `0034_message_delivery`) and the #123 body (0032). | `git log -- db/migrations/meta/_journal.json`; README :135-136 | Fix docs (A1). Process (P1). |
| F2 | **Lane C did not wait for its gate.** 9.4 has `after = ["8.7"]` (both edit `src/comms`), but 9.4 and 9.5 merged before 8.7. The overlap was resolved in merge commits (`217ea4e`, `ba3a17e`). | `tickets.toml`; first-parent merge order | Accept (no defect found). Process (P2). |
| F3 | **A merge damaged README.** `ba3a17e` re-added an outdated `app/internal/text-sweep/` line, so the README describes text-sweep twice. | README :20, :22 | Fix (A1). |
| F4 | **9.4 differs from the arch-epic.** There is no `message_cancelled` history kind, so a cancelled message is not on the timeline (E09-REQ-12, AD-E9-4); the build claims 15 per tick, not 50 (AD-E9-3). Deferred: the sender's permission is not re-checked at release. | 9.4 plan "Not done" and Decisions | Fix the timeline gap (A2). The permission re-check goes to the hiring manager (Q2). |
| F5 | **9.6 was reworked before merge** (`4461cfb`): the suggestion now follows the role's current setup, not the application's own version, and committee vote-dialog moves offer it too. The plan's Offer bullet still describes the old rule. | 9.6 plan; commit `4461cfb` | Accept the code. Update the plan line (A1). Confirm with the hiring manager (Q1). |
| F6 | **No plan for 9.5**, so its decisions and review notes are only in the PR body. | tree listing | Process (P3). |
| F7 | **Two setup steps have no record of being done:** the email-service webhook plus the `EMAIL_WEBHOOK_SECRET` Worker secret (9.5), and the every-minute cron trigger in Cloudflare (9.4). Without the webhook, Delivered and Bounced never appear. | PR #123, #126; README env table | A3. |

## Previous-retro follow-through

Epic 8 ran in parallel and its retrospective is written in this same batch, so there were no prior items to follow through on. The Epic 6 actions that still apply (a Playwright job in CI, a migration snapshot-chain guard) are followed in the [Epic 7 retrospective](../epic-ux-overhaul/epic-ux-overhaul-retrospective.md).

## Action items

| # | Action | Owner |
| --- | --- | --- |
| A1 | Docs cleanup: correct the migration numbers in README and the 9.1 plan, remove the duplicate text-sweep line, and update the 9.6 plan's Offer bullet. | Cleanup batch session |
| A2 | Put a cancelled message on the timeline, as E09-REQ-12 and AD-E9-4 ask. | Cleanup batch session |
| A3 | Confirm the 9.5 webhook and secret and the 9.4 cron trigger on preview and production, and record the date in the 9.4 and 9.5 plans. | BMad HQ with the hiring manager |
| A4 | Record the dated Safari and iPhone checks from the checklist, then mark each story done. | Hiring manager (records), Sofia (marks done) |
| P1 | Process: the coordinator assigns migration numbers when it starts a build, one number per story, so parallel builders never pick the same one. | BMad HQ |
| P2 | Process: before merging, the coordinator checks every `after` gate with `tickets.py next` and holds the PR until its gates are merged. | BMad HQ |
| P3 | Process: each build PR includes its plan, and the builder marks the story `built` with `tickets.py mark` in the same PR. | Builders, checked by BMad HQ |

## Decision records

None proposed. The 9.4 hold design is already recorded in the arch-epic (AD-E9-1..4).

## Acceptance verdict

**accepted-with-open-items** (declared criteria). Every ticket is finished (`built`), and every requirement is claimed by a merged PR except the timeline entry for a cancelled message (F4, A2). Two Done-when items are open: "each story has a dated Safari and iPhone check" (deferred by the hiring manager's decision) and the Bounced check, which depends on A3.

## Open questions

- Q1: Should an application on an older setup version get the current setup's suggested message (9.6 rework)?
- Q2: Accept that a sender demoted during the 5-minute hold still sends (9.4 deferral)?
- Q3: The 9.3 rating note has to be typed before the rating is chosen, because the rating saves on selection. Is that acceptable?

## Assumptions

- Headless run. The epic was resolved from its folder; `pending_tickets` was empty after the stories were marked built.
- The machine verdict counts the deferred Safari and iPhone checks as open items, not as a failure, because the hiring manager chose to skip them for now.
- Action items were proposed without the hiring manager; nothing was applied.
- The full multi-reviewer `bmad-review` over the epic diff was not run. The scope was narrowed to the plans, PR bodies and merge history.
