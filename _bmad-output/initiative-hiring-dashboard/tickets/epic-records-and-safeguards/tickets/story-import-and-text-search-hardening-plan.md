---
title: 'Import and text-search hardening'
type: bugfix
ticket: '4'
created: '2026-12-14'
status: in-progress
baseline_revision: '21960d85c9749f51c807e50a0e7551391f60d515'
route: full
route_source: auto
risk: low
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md]
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E02-REQ-32, E02-REQ-37, E02-REQ-43, INV-1, INV-9; Epic 2 retro A3 (F-R1, F-R4, F-R6)

**Problem:** After an import saves its candidates, an unexpected failure can still answer "Nothing was imported", and a lost answer only says "Couldn't reach the server", which invites a second Confirm that duplicates rows without email. The import and upload routes check transport (length, size, form) before permission, so an interviewer's oversize or malformed request is refused without a record. No import-side test covers extraction, history or search.

**Approach:** Guard every post-save step so a saved import always answers with its counts; change the wizard's Confirm failure to "may have saved" with a link to the candidate list; move a permission check ahead of the transport checks in both routes; add the missing tests.

## Boundaries & Constraints

**Always:** INV-1, INV-9. Refusals recorded through the existing `permissionFirst`/`assertAccess`. Audit details ids, enums and counts only (AD-15). Staff UI follows `docs/brand/DESIGN.md` "App typography (staff app)" and reuses `ErrorBox`, `textButton`.

**Never:** No migration, no resume/finish path, no cron or sweep change (F-R2 dropped), no wizard split. No change to 2.4's preview/matching/duplicate rules, 2.2's upload checks, or 2.5's extraction rules. No real applicant data in fixtures. Story 6.1 (admin demotion lock) and 6.3 (launch check) untouched.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| F-R1 | Post-save step throws | HTML-to-text or ZIP read throws for one file | 200 with `imported`, `files.attached`, that file in `files.skipped` | Logged without names |
| F-R1 | Unexpected throw in confirm route | `confirmImport` itself throws | 500 `save_failed` "The import may have saved. Check the role's candidate list before trying again." | Never "Nothing was imported" |
| F-R1 | Confirm gets no JSON answer | fetch rejects or non-JSON body | Wizard shows the "may have saved" text and a "Go to the candidate list" link; stays on Review | — |
| F-R1 | Preview gets no answer | as above, preview step | Unchanged "Couldn't reach the server" | — |
| E02-REQ-43 | Interviewer, oversize length | import route and upload route | 403; one `refused` event (action `candidate.imported` / `candidate.import_previewed` by `?step=`, `document.uploaded`) | Body never read |
| E02-REQ-43 | Interviewer, no length / bad form | both routes | 403; one `refused` event | — |
| INV-9 | Hiring manager, oversize | import route | 413 as today; no extra event | — |
| F-R6 | Import with PDF, .docx, Indeed HTML via route | `setAfterResponseForTests` captures task | Task extracts all three `searchable` | — |
| E02-REQ-32 | Imported file | profile history | A document entry with the hiring manager as actor | — |
| E02-REQ-37 | Word from each imported file | search as hiring manager | Candidate found | — |

</frozen-after-approval>

## Code Map

- `app/imports/[roleId]/route.ts` -- POST: same-origin, session, then length/size/form checks before `previewImport`/`confirmImport`; outer catch answers `IMPORT_FAILED_MESSAGE`. Insert the permission check after the session; read the step from the URL query `step` for the refusal's action.
- `app/applications/[applicationId]/documents/route.ts` -- same shape; insert permission check after the session.
- `src/access/import.ts` -- `confirmImport` post-commit loop: `readZipEntry` guarded, `uploadDocument` guarded, `htmlToText`/`indeedTextName`/`TextEncoder` NOT guarded. `IMPORT_FAILED_MESSAGE` used pre-save (keep). Add exported `checkImportAccess(actor, roleId, step)`.
- `src/access/documents.ts` -- `uploadDocument` uses `permissionFirst(actor, "document.manage", "document.uploaded", {type:"application", id})`; add exported `checkUploadAccess(actor, applicationId)` with the same call.
- `src/access/roles.ts:52` `permissionFirst` -- records only refusals (allowed records nothing), so the route's early check adds no event for allowed users.
- `app/(staff)/roles/[roleId]/import/import-wizard.tsx` -- `post()` maps fetch failure to code `network`; `confirm()` sets `error` text shown in `ErrorBox` (line ~312). Send `?step=` in the URL.
- `src/http/after-response.ts` `setAfterResponseForTests` -- capture the import route's extraction task.
- `tests/integration/import.test.ts` -- route `post` helper at line ~524; flaky store pattern at ~441. `tests/integration/text-extraction.test.ts`, `search.test.ts` for search and stub OCR setup; `tests/fixtures/docx.ts`, `pdf.ts`, `drive-folder.ts` (`indeedPage`) for synthetic files.
- `tests/integration/documents.test.ts:428` -- existing route refusal test to extend.
- `tests/e2e/import.spec.ts` -- add a `page.route` abort on the confirm POST.

## Tasks & Acceptance

**Execution:**
- [ ] `src/access/import.ts` -- wrap each file's whole post-commit body in try/catch (cause "couldn't be stored"); add `IMPORT_MAY_HAVE_SAVED` message and `checkImportAccess` -- a saved import always answers with counts.
- [ ] `src/access/documents.ts` -- add `checkUploadAccess` -- permission first for the route.
- [ ] `app/imports/[roleId]/route.ts` -- permission check after session, before length; action from `?step=preview` else `candidate.imported`; outer catch answers `IMPORT_MAY_HAVE_SAVED` once `confirmImport` has been called.
- [ ] `app/applications/[applicationId]/documents/route.ts` -- permission check after session, before length.
- [ ] `app/(staff)/roles/[roleId]/import/import-wizard.tsx` -- POST to `/imports/<id>?step=<step>`; on confirm `network` or `save_failed`, show the "may have saved" text with a link to `/roles/<id>` (`data-testid="import-may-have-saved"`).
- [ ] `tests/integration/import.test.ts` -- matrix rows F-R1 (throw in HTML step; route catch), E02-REQ-43 (interviewer oversize/no length/bad form, preview and confirm actions), F-R6 (route extraction task, history entry, search finds PDF, .docx, Indeed page).
- [ ] `tests/integration/documents.test.ts` -- interviewer oversize/no length/bad form → 403 and recorded.
- [ ] `tests/e2e/import.spec.ts` -- confirm aborted → "may have saved" message and link.

**Acceptance Criteria:**
- WHEN an interviewer's import or upload is refused at the route, the access log shall hold exactly one refusal for it.
- WHEN a hiring manager imports, the access log shall hold no more events than before this change.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

The early check is the same call the access layer already makes, so allowed requests record nothing twice; the later `permissionFirst` inside `previewImport`/`confirmImport`/`uploadDocument` stays as defence in depth. The step goes in the URL because the body is unread when the refusal is recorded; a missing or unknown `?step` records `candidate.imported`.

## Verification

**Commands:**
- `npx vitest run tests/integration/import.test.ts tests/integration/documents.test.ts` -- expected: all pass
- `npm test && npm run typecheck && npm run lint` -- expected: all pass
- `npx playwright test tests/e2e/import.spec.ts --trace off` -- expected: all pass
