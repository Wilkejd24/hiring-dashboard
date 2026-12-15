---
id: 7
type: story
title: "Daily purge"
parent: epic-records-and-safeguards
covers: [E06-REQ-11, E06-REQ-12, E06-REQ-13, E06-REQ-14, E06-REQ-15a]
invariants: [INV-6, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/tickets/story-retention-dates-and-legal-hold-plan.md]
after: [6]
refined: true
hitl: false
risk: high
---

# Daily purge

## Description

Once a day, delete every applicant record whose purge date (story 6.6's clock) has passed and that no legal hold covers: the application with every row that holds its data, then the person, their documents and stored files once they have no application left. Each purge is recorded with counts only. The same run prunes applicant links that can never work again (deferred from Epic 4). Deletes personal data: correctness and safety come first.

## Requirements

- **E06-REQ-11 — Daily purge:** Once a day, the purge job shall delete every application whose effective purge date has passed and that no active legal hold covers; before `PURGE_STARTS_ON` (2027-02-01 UTC) it shall delete nothing.
- **E06-REQ-08 (kept) — Hold wins:** IF a legal hold is placed on the candidate or the role before the purge commits that application, THEN the purge shall keep the application and everything with it.
- **E06-REQ-12 — Everything with it:** WHEN the purge deletes an application, it shall delete, in that application's own transaction, every row that holds that application's data (children first).
- **E06-REQ-13 — The person and files last:** WHEN a purged candidate has no application left, the purge shall delete their documents, document text, released legal holds and the person, and queue each stored file for deletion.
- **E06-REQ-13 — Other applications kept:** WHILE the candidate has another application, the purge shall keep the person and the documents of that application.
- **Role records:** WHEN a Filled or Closed role has no application left, the purge shall delete its share links and their viewers, and keep the role and its setups.
- **E06-REQ-14 — Purge recorded:** WHEN the purge deletes an application, it shall write one `record.purged` audit event (system actor) whose details hold only ids and per-table row counts, and never delete audit events.
- **E06-REQ-15a — Failed file deletes retried:** IF deleting a stored file fails, THEN the purge shall keep it queued with its attempt count and error code, and retry it on the next run until it succeeds.
- **Deferred from Epic 4:** The daily run shall delete applicant links that were replaced, or whose application was decided more than `APPLICANT_LINK_DAYS_AFTER_OUTCOME` days ago, except on held applications, recording the count only.
- **Last run shown:** WHEN a user with `record.manage` opens /records, the page shall show when the purge last ran, how many applications it purged and how many files are waiting to be deleted.
- **Guard:** IF a table references `application`, `person`, `document` or `share_link` (directly or through another table) and the purge does not handle it, THEN the test suite shall fail.

## Invariants & Boundaries

- Binding invariants: `INV-6` (Kept one year), `INV-9` (Every access recorded).
- Must not change: the audit log (append-only, never purged); roles and role setups; story 6.6's retention clock (reuse `effectivePurgeDateSql` and `isHeldSql`); the 15-minute text sweep.
- Never: names, emails, file names or text in audit details or logs; real applicant data in the repository; Neon, Cloudflare or GitHub settings changes.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Everything with it | One application with a row in every applicant table and two stored files; clock past its date | No row of it left in any table; files deleted; one `record.purged` with counts | Integration test |
| Held | Same, with a candidate hold; with a role hold | Untouched | Integration test |
| Before start | Clock before 2027-02-01 | Nothing deleted, nothing recorded | Integration test |
| Other application | Candidate with a second, live application | Person and that application's documents kept | Integration test |
| Role ended | Closed role whose last application is purged | Share links and viewers gone, role kept | Integration test |
| File retry | File store delete fails once | Stays queued (attempts 1, code); deleted next run | Integration test |
| Hold meanwhile | Hold placed after selection, before delete; hold insert in flight | Hold wins | Integration test (hook; two connections) |
| Job route | No, wrong-job or expired token | 404 and nothing runs | Integration test |
| Guard | FK graph from pg_catalog | Every referencing table handled | Integration test |

Verify: `npx vitest run`, `npx tsc --noEmit`, `npm run lint` pass.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/epic-records-and-safeguards.md
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, AD-4, AD-8, AD-11

## Notes

- From 6.6: select with `effectivePurgeDateSql` and `isHeldSql` (which reference the unaliased `application` and `role` tables), re-check under lock; no run before `PURGE_STARTS_ON`; delete released `legal_hold` rows with their candidate.
- `committee_feedback` and `application_vote` (PR #55, merged during the build) are purged with the application; the guard test caught them first.
- Story 6.11 ("Remove an applicant added by mistake") reuses `deleteApplicationDataTx`, `deletePersonIfEmptyTx` and `deleteEndedRoleShareLinksTx` (src/hiring/purge.ts).
