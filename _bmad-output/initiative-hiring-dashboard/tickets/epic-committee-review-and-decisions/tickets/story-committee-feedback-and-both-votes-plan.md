---
title: 'Committee feedback and both votes'
type: feature
ticket: 4
created: '2026-12-15'
status: done
baseline_revision: '59dcc76'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/tickets/story-committee-feedback-and-both-votes.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E03-REQ-37 … E03-REQ-50 (all), E03-REQ-51, E03-REQ-52, E03-REQ-53; INV-9

**Problem:** The committee's feedback and the two votes live in emails and minutes; the profile does not record them (hiring manager Q6, Q7).

**Approach:** Two tables (`committee_feedback`, `application_vote`) in one migration; hiring operations that validate and write history in the same transaction; gated access functions with new permissions `committee_feedback.manage` and `vote.record` (hiring manager, admin); a "Committee" card on the profile (feedback list and form, both votes with Record/Correct) and a votes column on the role's candidate list; after recording a vote, an offer opens the existing Move/Hire/Decline dialog prefilled.

## Boundaries & Constraints

**Always:** INV-9. Feedback: `received_on` date (not after today in America/Chicago), `source` trimmed 1–120, `body` trimmed 1–5,000; edit by hiring manager or admin with history (`committee_feedback_added`, `from_value 'edited'` on edits). Votes: append-only rows `(id, application_id, body 'committee'|'consistory', outcome, decided_on date, note ≤2,000 nullable, correction_reason nullable, recorded_by, recorded_at)`; check committee ⇒ recommended|declined, consistory ⇒ approved|declined; current vote per body = newest `recorded_at` (tie: id); a second vote on a body that already has one is a correction and needs `correction_reason` (1–500); consistory needs a current Recommended committee vote; correcting the committee vote to Declined while a consistory vote exists is refused ("Correct the consistory vote first."); no vote on Declined or Withdrew applications (Hired allowed for corrections only if a vote exists); `decided_on` not after today (church time zone). History `vote_recorded` / `vote_corrected` with `to_value` = outcome enum and `from_value` = previous outcome on corrections; notes, reasons, sources and feedback text never in history `from/to` or audit details. Audit details: ids, `body`, `outcome`, `decidedOn` only. Migration adds only; revokes UPDATE (not DELETE) on `application_vote` from `hiring_app`; `committee_feedback` keeps UPDATE (edits). Interviewers read both; any change refused and recorded. Share links never read these tables.

**Never:** a vote changing stage or outcome by itself; scores; feedback on share links; a vote by link holders; deleting votes.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E03-REQ-37/38 | Record feedback | HM, valid | row; history; card lists it; interviewer reads it | — |
| E03-REQ-39/40 | Bad feedback | empty, 5,001, source 121, tomorrow | field errors; nothing written | — |
| E03-REQ-41 | Edit feedback | HM edits text | saved; history `committee_feedback_added` from `edited` | — |
| E03-REQ-42/48 | Committee vote | Recommended, today | current vote shown on profile and list | — |
| E03-REQ-43/44 | Consistory order | consistory first; then after Recommended | refused; then saved | — |
| E03-REQ-45 | Correction | second committee vote with reason | newest current; both rows kept; `vote_corrected` | missing reason refused |
| Committee correction | to Declined with consistory present | refused | — | — |
| E03-REQ-46 | Future date | tomorrow (Chicago) | refused | — |
| E03-REQ-47 | Offer | after Recommended / Approved / Declined | offers Move to "Consistory vote" (if the stage exists) / Record hire / Decline, opening the existing dialog; nothing changes until confirmed | — |
| E03-REQ-49 | Ended application | Declined | refused | — |
| E03-REQ-50 | Long note | 2,001 | refused | — |
| E03-REQ-53 | Interviewer | any change | refused, recorded | — |
| Append-only | DB | `UPDATE application_vote` as hiring_app | permission denied | — |

</frozen-after-approval>

## Code Map

- `src/hiring/schema.ts` -- `committeeFeedback`, `applicationVote` tables; `src/hiring/model.ts` vote enums and labels
- `src/hiring/committee.ts` (new) -- `recordFeedbackTx`, `editFeedbackTx`, `listFeedbackTx`, `recordVoteTx`, `currentVotesTx`, `votesByApplicationTx(roleId)`; history via `appendHistoryTx` (`src/hiring/history.ts`); church-date helper (find the existing America/Chicago date code, e.g. in `app/(staff)/format.ts` or `src/hiring/*`, and reuse)
- `src/identity/permissions.ts` -- add `committee_feedback.manage`, `vote.record` to HIRING_MANAGER
- `src/access/committee.ts` (new) -- access functions on the `src/access/notes.ts` pattern (`permissionFirst` → validate → `withAccess`)
- `src/access/candidates.ts` -- `getApplication` adds `committeeFeedback` and `votes`; `src/access/roles.ts` / `listApplicationsTx` -- current votes per application for the list
- `app/(staff)/roles/actions.ts` -- feedback and vote actions
- `app/(staff)/roles/[roleId]/applications/[applicationId]/committee-card.tsx` (new) -- placed after the Writeup card; vote forms (outcome radio, date input defaulting to today, note, correction reason when correcting); after a vote, a status line with the offered action button that opens the existing `move-menu.tsx` dialog (export a way to open it prefilled)
- `history-card.tsx` -- texts for `committee_feedback_added` (edited), `vote_recorded`, `vote_corrected` ("recorded the committee vote: Recommended")
- `app/(staff)/roles/[roleId]/page.tsx` -- a compact "Votes" cell (e.g. "Committee: Recommended · Consistory: Approved")
- migration -- next free number after the journal's last; `REVOKE UPDATE ON "application_vote" FROM hiring_app;`
- `tests/integration/committee.test.ts` (new), helpers TRUNCATE, `tests/e2e/committee.spec.ts` (new); README section and audit events

## Tasks & Acceptance

**Execution:**
- [x] schema, model, migration
- [x] domain, permissions, access
- [x] profile card, list cell, history texts, actions
- [x] integration (every matrix row, append-only grant as hiring_app), e2e, README

**Acceptance Criteria:**
- WHEN the hiring manager records Recommended then Approved, the hiring dashboard shall show both votes with dates on the profile and the candidate list and offer to record the hire.

## Implementation Notes

- Preview check (hiring manager, Safari, 2026-12-15): all 7 vote and count checks passed on the deployed preview (main 42f5f97, with #73 and migration 0025_vote_entered_after_hire).

- Migration is `0023_committee_feedback_and_votes` (built as `0017`, renumbered through `0019` and `0020` as main took those numbers, then `0023` after main's `0022`, since `0021` would sort below it; shipped in #55). drizzle-kit first proposed `0016_…` and overwrote `0016_snapshot.json`; renamed and restored per README). It ends with `REVOKE UPDATE ON "application_vote" FROM hiring_app;`; `audit-permanent.test.ts` now expects SELECT, INSERT, DELETE on that table.
- The church date helper reused is `churchDate`, moved to `src/core/church-date.ts` by review fix 1; `src/comms/model.ts` re-exports it.
- `withAccess` gained an optional `allowedAction(result)` so one call records `vote.recorded` or `vote.corrected` depending on whether the vote turned out to be a correction (known only inside the locked transaction). Refusals use `action` (`vote.recorded`).
- Vote history rows carry the vote id in `subject_id`; `listHistoryTx` reads the body from `application_vote` for the text ("recorded the committee vote: Recommended", corrections add "(was …)"). `HistoryItem` has an optional `voteBody`.
- Votes on one application are serialised by `SELECT … FOR UPDATE` on the application row, so two simultaneous first votes become one vote and one correction refused for its missing reason.
- Hiring-rule refusals (future date, consistory first, ended application, committee → Declined with a consistory vote) are `HiringInputError`s: nothing written, no audit event (the existing convention). Interviewer attempts are recorded refusals.
- The offered next step is client state on the Committee card after a successful save (it is not shown again after a reload). It opens `OfferedMoveButton` from `move-menu.tsx`, the same `ReasonDialog` as Move ▾, with the reason prefilled ("Committee vote: Recommended (Dec 18).").
- A first vote's `correctionReason`, if sent, is not stored.
- **Follow-up after the Epic 3 retrospective (hiring manager, 2026-12-15):** a vote may be recorded on a Hired application (retro Q3); it is stored with `entered_after_hire` (migration `0025_vote_entered_after_hire`) and shows "entered after the hire" on the card and in History. The role page's Share links card shows the emailed-attachment count beside "Opened through a link" at all times (retro Q2).

- **Preview checklist (hiring manager, Safari, owed; story stays built until it passes):**
  1. Add committee feedback (date, source, text); it shows on the profile. An interviewer sees it with no Add or Edit buttons.
  2. Record a committee Recommended vote: it shows on the profile and in the candidate list's Votes column; the offer opens the move dialog with the reason filled in.
  3. A consistory vote before any committee vote, and a vote dated in the future, are refused.
  4. Correct a vote with a reason: both entries stay listed, and History shows the correction.
  5. A consistory Approved vote offers Record hire; nothing changes until the dialog is confirmed.
  6. (Q3) Record the hire on a candidate with a committee Recommended vote but no consistory vote. Then record the consistory vote: it saves, and the card and History both say "entered after the hire".
  7. (Q2) On an open role, the Share links card shows "Opened through a link: N · Emailed attachments: entered when the role is Filled or Closed". After marking a test role Filled with a count, it shows "Emailed attachments: <that count>".

## Plan Change Log

## Review Triage Log

**Pass 1 (quick lens, 2026-12-15).** Verdicts: high 0, medium 1, low 4. Patched 4; 1 fixed in the plan.

| # | Finding | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | `src/hiring/committee.ts` imports `src/comms/model` (dependency direction) | low | patch | README rule Comms → Hiring; `churchDate` moved to `src/core`, Comms re-exports |
| 2 | `withAccess` `allowedAction` undocumented and untested at the gate | low | patch | focused test and README line; design note "staff paths unchanged" amended |
| 3 | In-transaction refusals recorded on `application_vote`/`committee_feedback` with no id | low | patch | record is now the application; new ids in details |
| 4 | Next-step offer after a correction can move a candidate backwards (E03-REQ-47) | medium | patch | offer only after a first vote and only forward |
| 5 | Plan `context:` points to a missing path | low | fixed in plan | path corrected (plan file only) |

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean
- `npx drizzle-kit generate` -- expected: no changes
- `npm test` -- expected: pass
- `npx playwright test --trace off` -- expected: pass
