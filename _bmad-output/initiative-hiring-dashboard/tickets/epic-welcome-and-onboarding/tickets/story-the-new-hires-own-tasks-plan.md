---
title: "The new hire's own tasks (8.6)"
type: feature
ticket: 6
created: '2026-12-15'
status: ready-for-dev
baseline_revision: 'fd62ac49102a769058c45dafd7d341f0b1b41f6a'
route: full
route_source: auto
risk: high
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md]
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E08-REQ-40, E08-REQ-41, E08-REQ-42, E08-REQ-43, E08-REQ-44, E08-REQ-45, E08-REQ-46, E08-REQ-54; INV-8, INV-9

**Problem:** The welcome page (8.5) lists the new hire's tasks but they can't do them. Details (address, emergency contact) are sensitive and must be sealed.

**Approach:** Four task kinds behind the applicant cookie under `/my/welcome-tasks/**`: acknowledge, upload (as an application document), details (sealed per AD-E8-4), tick. Staff Onboarding section shows submissions to `onboarding.manage`; interviewers see Done only.

**Always:** INV-8 application comes from the cookie's link, never the request. INV-9 audit/history carry ids, enums, counts only, never details, file names or tokens. Only D12 fields. Correction window until `start_date + 30`. Everything through the access layer.

**Never:** SSN, bank, tax, health fields; details in history, audit, logs, search, messages; a new secret; touching `/my/page.tsx`, `src/hiring/onboarding.ts`, `src/access/onboarding.ts` beyond additive exports (8.5 owns them); the reminders (8.7); any message sent from a task.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected | Error handling |
|----|----------|---------------|----------|----------------|
| E08-REQ-40 | Acknowledge | open acknowledge task, ticked | `acknowledged_at` set, Done, done_by null | un-ticked: 400 |
| E08-REQ-41 | Upload | PNG to upload task | document attached to application, task Done | bad type/size: document rules message |
| E08-REQ-42 | Details | valid D12 fields | sealed row, Done; resubmit allowed to start+30 | after window: refused; field errors per field |
| E08-REQ-43 | Extra field | `ssn` in body | dropped, never stored | n/a |
| E08-REQ-44 | Staff view | interviewer vs onboarding.manage | Done only vs details shown | no permission: no details |
| E08-REQ-45 | Tick | tick task | Done | already done: no-op |
| E08-REQ-46 | Any submission | submit | history + access log with ids only; grep log has no address | n/a |
| INV-8 | Other hire's task id | task of another onboarding | 404, nothing changed | n/a |

</frozen-after-approval>

## Code Map

- `src/hiring/new-hire-details-seal.ts` -- DONE: D12 Zod schema, AES-GCM seal/open (pure).
- `src/hiring/documents.ts` `attachDocumentTx`, `src/core/document-types.ts` `checkDocumentFile`, `src/access/documents.ts` -- upload pattern to reuse.
- `app/(apply)/my/steps/[stepId]/route.ts`, `src/access/steps.ts` -- applicant-cookie route + access pattern (same-origin, no-store, 411/413).
- `src/access/applicant.ts` -- cookie, `findLinkTx`, `linkState`.
- `src/hiring/purge.ts` `APPLICATION_ROWS` -- add `new_hire_details` (children first).
- Depends on 8.1/8.4: `onboarding`, `onboarding_task` tables, `src/hiring/onboarding.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `src/hiring/new-hire-details-seal.ts` + unit test -- seal/open
- [ ] migration `new_hire_details` + `onboarding_task.acknowledged_at/document_id`; schema.ts
- [ ] `src/hiring/new-hire-tasks.ts` -- Tx ops (acknowledge, upload attach, details save, tick)
- [ ] `src/access/new-hire-tasks.ts` -- cookie-gated wrappers, audit, history
- [ ] `app/(apply)/my/welcome-tasks/**` -- routes and task screens (iPhone first)
- [ ] staff `onboarding-section.tsx` -- submissions, interviewer sees Done only
- [ ] `purge.ts`, `candidate-export.ts` -- sealed details
- [ ] `tests/integration/new-hire-tasks.test.ts`, `tests/e2e/onboarding.spec.ts`

**Acceptance Criteria:** the I/O matrix rows; the purge guard test passes; audit/history/log contain no details.

## Implementation Notes

- 2026-12-15: 8.4 isn't merged, so DB-backed tasks wait for it. Pure seal done first. Sandbox needs `pg_ctlcluster 16 main start` and role `hd` to run integration tests.
