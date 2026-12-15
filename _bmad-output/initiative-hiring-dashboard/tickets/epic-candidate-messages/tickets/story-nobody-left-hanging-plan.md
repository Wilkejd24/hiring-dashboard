---
title: 'Nobody left hanging'
type: feature
ticket: '3'
created: '2026-12-15'
status: done
baseline_revision: '34a5eb303b2ecd53568ba063ed5430ecb78511e0'
route: full
route_source: auto
risk: medium
review: thorough
review_source: pinned
lenses_ran: [blind-hunter, edge-case-hunter, verification-gap, intent-alignment]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/tickets/story-send-a-message-from-the-profile-plan.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E05-REQ-24, E05-REQ-25, E05-REQ-26, E05-REQ-27, E05-REQ-28, E05-REQ-29, E05-REQ-30, E05-REQ-31, E05-REQ-40; INV-5, INV-9

**Problem:** Nothing tells the hiring manager that an open candidate has heard nothing for weeks (INV-5).

**Approach:** Compute last contact on read (AD-28) from Sent messages, logged contacts and the application's creation. Flag open applications in Open/On Hold roles at 14+ days on the candidate list, the profile and as a per-role count on the roles home. A Log contact dialog on the Messages card records calls and outside emails (new `logged_contact` table), optionally as the decision.

## Boundaries & Constraints

**Always:** INV-5 as E05-REQ-25 states it. INV-9 — `contact.logged` with ids, way and is_decision only; never the note. Logged contact notes are applicant data (purged by E06 with the application). Days are counted in America/Chicago calendar days.

**Never:** a stored flag or scheduled job; reminders by email; the decision readout or batch send (5.4).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E05-REQ-24, 25 | Stale | Open role, no outcome, created 15 days ago, no contact | Flagged, 15 days | — |
| E05-REQ-25 | Boundary | Created 13 days ago; 14 days ago | Not flagged; flagged | — |
| E05-REQ-24 | Sent message | Created 30 days ago, Sent message 3 days ago | Not flagged, 3 days | — |
| E05-REQ-31 | Failed only | Created 20 days ago, Failed message yesterday | Flagged, 20 days | — |
| E05-REQ-25 | Not open | Declined application; Draft, Filled or Closed role | Not flagged | — |
| E05-REQ-25 | On Hold | On Hold role, stale | Flagged | — |
| E05-REQ-27 | Roles home | Two stale in role A, none in B | "2 waiting 14+ days" on A only | — |
| E05-REQ-28, 29 | Log contact | Phone, today, note "Left voicemail" | Saved; flag clears; shown with messages; history `contact_logged` | — |
| E05-REQ-28 | Future date | Tomorrow (Chicago) | invalid_input "Choose today or an earlier date." | — |
| E05-REQ-28 | Limits | Note 1,001 chars; unknown way | Field errors | — |
| E05-REQ-30 | Decision | Log contact with "This was the decision" | Stored is_decision true; shown "Decision" badge | — |
| E05-REQ-40 | Interviewer | Logs contact | forbidden, refusal recorded; sees contacts | — |

</frozen-after-approval>

## Code Map

- `src/comms/schema.ts` -- add `contactWay` enum and `loggedContact` table (arch-epic). History kind `contact_logged` exists from 5.1.
- `src/hiring/candidates.ts` `listApplicationsTx` -- candidate list rows; add `lastContactAt`, `daysSinceContact`, `noContact` via a comms helper (comms reads hiring; hiring must not import comms — compute in `src/access/roles.ts` `getRole` by merging a map from `src/comms/contacts.ts lastContactByApplicationTx(tx, applicationIds)`).
- `src/hiring/roles.ts` `listRolesTx` -- roles home; merge `staleCountByRoleTx(tx)` in `src/access/roles.ts listRoles`.
- `app/(staff)/roles/[roleId]/page.tsx` -- candidate list table: add a "Last contact" cell with the flag.
- `app/(staff)/page.tsx` -- roles home: count line per role.
- `app/(staff)/roles/[roleId]/applications/[applicationId]/messages-card.tsx` (5.1) -- add Log contact button/dialog and list logged contacts merged with messages by time.
- `app/(staff)/format.ts` -- day formatting in the church zone.

## Tasks & Acceptance

**Execution:**
- [ ] `src/comms/schema.ts` + the next free migration (main has 0014; expect `0016_logged_contact.sql`; generate, then rename if drizzle-kit proposes a used prefix, restoring any overwritten snapshot from git).
- [ ] `src/comms/contacts.ts` -- `contactSchema`, `logContactTx`, `listContactsTx`, `lastContactByApplicationTx`, `staleCountByRoleTx`, pure `daysSince(from, now)` and `isStale` (`NO_CONTACT_DAYS = 14`).
- [ ] `src/access/messages.ts` -- `logContact` (`message.send`, event `contact.logged`), contacts in the profile's messages list.
- [ ] `src/access/roles.ts` -- merge last contact into `getRole` list rows and stale counts into `listRoles`.
- [ ] UI: candidate list cell, profile header line "No contact for 15 days" (flag) or "Last contact Dec 3", roles home count, Log contact dialog.
- [ ] Tests: `tests/integration/contacts.test.ts` (matrix rows, with injected `now`), e2e flag + log contact.
- [ ] README: No-contact flag and Log contact.

**Acceptance Criteria:**
- E05-REQ-26: WHEN the candidate list renders, the system shall show the flag and days since last contact on each flagged row.

## Implementation Notes

- Preview check (hiring manager, Safari, 2026-12-15): all no-contact flag and Log contact (6 steps) checks passed.

- 2026-12-15 (BMad HQ): status set back to built. The retrospective closure marked this done, but the hiring manager's Safari preview check has not been reported yet. Mark done when it passes.

- 2026-12-15: implemented by a coding subagent from this plan. Migration `0016_logged_contact` (drizzle-kit proposed `0014_`; renamed, `0014_snapshot.json` restored from git, new snapshot saved as `0015_snapshot.json`). `logged_contact.note` is nullable (blank note = null), CHECK 1–1,000 chars.
- Last contact is a church calendar date: `churchDate(created_at)`, `churchDate(max sent_at where sent)`, `max(contacted_on)`; the latest wins. Pure helpers (`CHURCH_TIME_ZONE`, `churchDate`, `daysSince`, `isStale`, `NO_CONTACT_DAYS`) live in client-safe `src/comms/model.ts` and are re-exported from `src/comms/contacts.ts`.
- Access: `listContacts(actor, applicationId, now?)` returns `{ contacts, lastContact }` (`candidate.view`, records no event of its own, like `listMessages`); `logContact(actor, applicationId, input, now?)` (`message.send`, permission checked before validation). `getRole` adds `lastContact: Record<applicationId, LastContact>` (like `documentCounts`); `listRoles` rows gain `noContactCount`. Both take an optional `now` for tests.
- History: `contact_logged` with the way in `to_value` (shown "logged a contact (phone)"); Hiring keeps its own way-label copy (Hiring never imports Comms).
- Logging is allowed on any application (a decision call after a decline counts, D8).

- Verification after review fixes (2026-12-15, builder session, merged with main at 0015): typecheck and lint clean; `drizzle-kit generate` no changes; `npm test` 41 files, 567 passed; `npm run e2e -- --trace off` 21 passed.

## Plan Change Log

## Review Triage Log

### Pass 1 (2026-12-15) — lenses: blind-hunter, edge-case-hunter, verification-gap, intent-alignment

Counts: medium 2, low 12, rejected 3, deferred 2, accepted deviation 1.

| # | Finding (lens) | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | Contact sort puts ended rows and missing dates above flagged waiting candidates; untested (blind, edge, vgap) | medium | patch | Comparator sorted by date only. Flagged first, outcome last; e2e sort test. |
| 2 | Date picker max/default from the server's `today` block logging after Chicago midnight on an open page (edge) | medium | patch | Today computed client-side when the dialog opens; server still checks. |
| 3 | A server `way` error is hidden when a date/note error also returns (blind) | low | patch | Fieldset gets its own field error. |
| 4 | Empty state says "No messages yet." with logged contacts possible (blind) | low | patch | Wording covers both. |
| 5 | Any past date (1900) accepted (blind, edge) | low | patch | Refuse dates over a year back; not "before the application", since imported hires had contact before their import. |
| 6 | "This was the decision" may be ticked before an outcome (blind) | low | patch | Hint in the dialog; 5.4 defines the count. |
| 7 | Church time zone defined twice (blind) | low | patch | One constant. |
| 8 | "14+" hard-coded (blind) | low | patch | `NO_CONTACT_DAYS`. |
| 9 | Contact-way labels copied into Hiring without a guard (blind) | low | patch | Key-equality test. |
| 10 | List date label computed without the flag's `now` (blind) | low | patch | Same `now`. |
| 11 | Messages and contacts never checked in date order together (vgap, blind) | low | patch | e2e case. |
| 12 | Log contact without an email untested (vgap) | low | patch | e2e assertion. |
| 13 | Shown dates never checked (vgap) | low | patch | e2e asserts Chicago date text. |
| 14 | Interviewer refusal only tested at the access layer (intent) | low | reject | Same pattern as every other action; the button is absent in e2e. |
| 15 | Roles-home count loads all open ids; bind-parameter limit (blind, edge) | low | reject | 2–3 hires a year; tens of applications. |
| 16 | Note over 1,000 only by surrounding spaces is accepted trimmed (intent) | low | reject | Stored text is within the limit. |
| 17 | Logged contacts can't be corrected (blind) | — | defer | Product gap; deferred-work entry; README notes it. |
| 18 | `logged_contact` FK blocks deleting an application that has contacts (intent) | — | defer | E06 purge owns deletes; deferred-work entry. |
| 19 | Three queries per list, not AD-28's one grouped query (intent) | — | accept | Same result; simpler to read; volume is tiny. |
| 20 | Teardown fix absent from the diff (vgap) | false | reject | Already on main (same lines), so it no longer shows in the diff. |

## Design Notes

- Flag style: Wheat warning chip like the no-email warning (`⚠ 15 days`) — DESIGN.md contrast rules; never colour alone (text says "No contact 15 days").
- `daysSince` uses calendar dates in America/Chicago: date(now) − date(last contact).
- A logged contact's `contacted_on` is a date; it counts as that day.
- A logged contact's date is today or up to 365 days earlier (Chicago); older dates are refused with "Choose a date within the last year."
- "This was the decision" may be ticked before the application has an outcome (the dialog shows "No decision is recorded on this application yet."); story 5.4 decides how such a contact counts as told.
- Logged contacts can't be edited or removed (known gap).

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean
- `npx vitest run tests/integration/contacts.test.ts tests/integration/audit-permanent.test.ts` -- expected: pass
- `npm test` -- expected: all pass
- `npm run e2e -- --trace off tests/e2e/messages.spec.ts` -- expected: pass
- `npx drizzle-kit generate` -- expected: no schema changes

## Approval

Self-approved 2026-12-15 for BMad HQ (headless). Choices follow HM-Q6, Q8 recommendations.
