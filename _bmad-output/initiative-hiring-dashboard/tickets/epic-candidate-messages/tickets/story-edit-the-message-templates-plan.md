---
title: 'Edit the message templates'
type: feature
ticket: '2'
created: '2026-12-15'
status: in-progress
baseline_revision: '4788b28771e37b74e1de4f2aac1494e10fcc6ec1'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
context:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/tickets/story-send-a-message-from-the-profile-plan.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E05-REQ-18, E05-REQ-19, E05-REQ-20, E05-REQ-21, E05-REQ-22, E05-REQ-23, E05-REQ-40; INV-9

**Problem:** The five starter templates from 5.1 can't be changed, so the hiring manager can't make them sound like the church or add new ones.

**Approach:** A Templates page (`/templates`, header link "Templates" for `message.send` holders) listing active then retired templates, with New template, Edit, Retire and Restore. One Zod schema shared by form and server; unknown fill-ins and duplicate names refused.

## Boundaries & Constraints

**Always:** INV-9 — every create, update, retire and restore records `message_template.*` with ids and kind only (never names, subjects or bodies); interviewer attempts are refused and recorded. Templates are never deleted. Sent messages keep their stored text.

**Never:** per-role templates; rich text; sending from this page; changes to 5.1's send flow other than reading only active templates (already so).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E05-REQ-18 | Create | Name "Interview invite", kind update, subject, body with `{first name}` | Saved; offered in Send message | — |
| E05-REQ-18 | Edit | Change "Next step" body | Saved; next draft uses the new body | Same values → ok, no event |
| E05-REQ-19, 20 | Retire / restore | Retire "Next step"; then restore | Not offered while retired; offered again after; earlier sent messages unchanged | — |
| E05-REQ-22 | Unknown fill-in | Body has `{nickname}` | invalid_input naming `{nickname}` | — |
| E05-REQ-23 | Duplicate name | "next step" when "Next step" exists | invalid_input "A template with this name already exists." | Unique index race → same message |
| E05-REQ-21 | Fill-ins listed | Open editor | The four fill-ins shown with what each becomes | — |
| E05-REQ-40 | Interviewer | Opens /templates or saves | Page refused view; save forbidden and recorded | — |
| Limits | Lengths | Name 1–80, subject 1–200, body 1–10,000 | Field errors | — |

</frozen-after-approval>

## Code Map

- `src/comms/schema.ts` `messageTemplate` (5.1) -- columns name, kind, subject, body, retired_at, created_by, updated_by.
- `src/comms/fill-ins.ts` (5.1) -- reuse the fill-in list; add `unknownFillIns(text)` if 5.1 has none.
- `src/comms/messages.ts` (5.1) -- `listTemplatesTx` returns active only for sending; add `listAllTemplatesTx` in `src/comms/templates.ts`.
- `src/access/messages.ts` (5.1) -- add template functions; pattern: `permissionFirst` + `withAccess` + `hiringResult`.
- `app/(staff)/layout.tsx` -- header link like Users / Access log, shown when `can(appRole, "message.send")`.
- `app/(staff)/users/` -- list + edit page pattern to mirror.
- `src/core/errors.ts` `isUniqueViolation`.

## Tasks & Acceptance

**Execution:**
- [ ] `src/comms/templates.ts` -- `templateSchema`, `listAllTemplatesTx`, `createTemplateTx`, `updateTemplateTx`, `setTemplateRetiredTx`.
- [ ] `src/access/messages.ts` -- `listAllTemplates`, `createTemplate`, `updateTemplate`, `retireTemplate`, `restoreTemplate` (`message.send` for all, including the list; listing is church content, so it records only refusals, not an allowed event).
- [ ] `app/(staff)/templates/page.tsx`, `template-form.tsx`, actions -- list, New, Edit (dialog), Retire/Restore.
- [ ] `app/(staff)/layout.tsx` -- Templates link.
- [ ] `tests/integration/templates.test.ts`, `tests/e2e/templates.spec.ts`.
- [ ] README: Templates bullet in Messages section.

**Acceptance Criteria:**
- E05-REQ-20: WHEN a template is retired, the system shall leave it out of Send message's template list.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean
- `npx vitest run tests/integration/templates.test.ts tests/integration/messages.test.ts` -- expected: pass
- `npm test` -- expected: all pass
- `npm run e2e -- --trace off tests/e2e/templates.spec.ts` -- expected: pass

## Approval

Self-approved 2026-12-15 for BMad HQ (headless). Quick review: church content only, no email sent, no applicant data.
