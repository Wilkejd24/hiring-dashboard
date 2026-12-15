---
title: 'Edit the message templates'
type: feature
ticket: '2'
created: '2026-12-15'
status: done
baseline_revision: '4788b28771e37b74e1de4f2aac1494e10fcc6ec1'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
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
- [x] `src/comms/templates.ts` -- `templateSchema`, `listAllTemplatesTx`, `createTemplateTx`, `updateTemplateTx`, `setTemplateRetiredTx`.
- [x] `src/access/messages.ts` -- `listAllTemplates`, `createTemplate`, `updateTemplate`, `retireTemplate`, `restoreTemplate` (`message.send` for all, including the list; listing is church content, so it records only refusals, not an allowed event).
- [x] `app/(staff)/templates/page.tsx`, `template-form.tsx`, actions -- list, New, Edit (dialog), Retire/Restore.
- [x] `app/(staff)/layout.tsx` -- Templates link.
- [x] `tests/integration/templates.test.ts`, `tests/e2e/templates.spec.ts`.
- [x] README: Templates bullet in Messages section.

**Acceptance Criteria:**
- E05-REQ-20: WHEN a template is retired, the system shall leave it out of Send message's template list.

## Implementation Notes

- Preview check (hiring manager, Safari, 2026-12-15): all templates (6 steps) checks passed.

- 2026-12-15 (BMad HQ): status set back to built. The retrospective closure marked this done, but the hiring manager's Safari preview check has not been reported yet. Mark done when it passes.

- 2026-12-15: implemented by a coding subagent from this plan. No migration.
- `templateSchema` lives in `src/comms/template-schema.ts` (no database imports) and is re-exported from `src/comms/templates.ts`: the form imports it to check fields before submitting, which a module importing drizzle could not offer to a client component. `unknownFillIns` and `FILL_IN_MEANINGS` added to `src/comms/fill-ins.ts`.
- Unknown fill-ins are refused in the subject and the body (same matching as `unfilledFillIns`). Names: 1–80, one line; duplicate check is `lower(name)` in SQL, retired templates included, the template itself excluded; the unique-index race maps to the same message (`isUniqueViolation`), covered by a test that holds an uncommitted insert of the same name.
- Events carry `{ kind }` only. Unchanged update and retire-when-retired / restore-when-active return ok with no event (the `updateUser` pattern). Retired templates can still be edited.
- `Dialog` in `app/(staff)/roles/ui.tsx` gained an optional `wide` prop for the editor's fill-ins panel; template dialogs mount only while open and hand focus back to their button.
- `/templates` added to the style sweep in `tests/e2e/usability.spec.ts`.

- Verification after review fixes (2026-12-15, builder session): typecheck and lint clean; `npm test` 37 files, 485 passed; `npm run e2e -- --trace off` 18 passed.

## Plan Change Log

## Review Triage Log

### Pass 1 (2026-12-15) — quick review, one reviewer

Counts: medium 2, low 4, rejected low 1.

| # | Finding | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | Two editors: the later save overwrites the earlier one | medium | patch | `updateTemplateTx` wrote all fields; now refuses when `updatedAt` changed since the dialog opened. |
| 2 | Race test sleeps 500 ms, so it can pass without reaching the unique index | medium | patch | Test now waits on `pg_locks`; rename race added. |
| 3 | Focus falls to the page after Retire/Restore | low | patch | Focus moves to the counterpart button or heading. |
| 4 | Kind error announced twice; radios not linked to it | low | patch | Box shows only non-field errors; `aria-describedby` added. |
| 5 | Name one-line rule untested | low | patch | Case added. |
| 6 | `maxLength` hides the length messages | low | reject | Same as every other staff form; the server still checks. |
| 7 | Stale retired flag after another user's change | low | patch (with #1) | Retire/Restore also send `updatedAt`. |

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean
- `npx vitest run tests/integration/templates.test.ts tests/integration/messages.test.ts` -- expected: pass
- `npm test` -- expected: all pass
- `npm run e2e -- --trace off tests/e2e/templates.spec.ts` -- expected: pass

## Approval

Self-approved 2026-12-15 for BMad HQ (headless). Quick review: church content only, no email sent, no applicant data.
