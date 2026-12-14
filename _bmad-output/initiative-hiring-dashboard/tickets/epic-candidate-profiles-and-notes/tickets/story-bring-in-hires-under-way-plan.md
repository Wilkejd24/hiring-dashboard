---
title: 'Bring in hires under way'
type: feature
ticket: '4'
created: '2026-12-14'
status: done
baseline_revision: 'e95c1fd358aed033300d3063d1eda8e1ef1c8c68'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/epic-2-screens.html
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E02-REQ-07, E02-REQ-20, E02-REQ-33, E02-REQ-34, E02-REQ-35, E02-REQ-36, E02-REQ-57, E02-REQ-58, E02-REQ-62, E02-REQ-63, E02-REQ-64, E02-REQ-65, E02-REQ-66, E02-REQ-67, E02-REQ-68, E02-REQ-69, E02-REQ-42, E02-REQ-43, E02-REQ-50; INV-1, INV-6, INV-9

**Problem:** Hires already under way live in Assist AI and a shared Drive folder; the dashboard has no way to bring them in, so their profiles would be retyped by hand.

**Approach:** A four-step import page per role (choose CSV and optional Drive ZIP → match stages and outcomes → review → done). The browser parses the CSV and reads only the ZIP's file list; the server previews (same-person linking, duplicates, ratings, file matching) without writing; confirm resends CSV, ZIP and hand assignments, the server re-checks everything, creates the applications in one transaction, then stores each file through story 2.2's upload path (Indeed HTML as text). `.odt` joins the document types everywhere, with a migration replacing the media-type check.

## Boundaries & Constraints

**Always:** INV-1 (Shared by choice), INV-6 (Kept one year), INV-9 (Every access recorded). New permission `candidate.import` (hiring manager, admin); interviewer page and route attempts refused and recorded. Applications through `addCandidateTx` (same-person linking, duplicate refusal, current setup version, first stage only when no stage column), origin `imported`. Rating Advance→strong, Maybe→maybe, Pass→not_a_fit, none→unrated; never top_candidate. `decided_at` = row date, else import time; no backdated history entry (AD-21). ZIP matching, limits and hand assignment per AD-22; HTML per AD-23 (`htmlToText` pure, `src/core/html-text.ts`); `.html`/`.htm` accepted only inside the ZIP. Files attach only to applications this import creates, each through `uploadDocument` (type, size, first-bytes check, storage, `document.uploaded`). Audit details: ids, enums, counts only — one `candidate.imported` event with created application ids and counts. Nothing saved before confirm. Type rules from story 2.6: sans only, no uppercase or letter-spacing except the h1, nothing under 12px, semibold under 14px, tabular figures for numbers. Synthetic test data only.

**Decisions (BMad HQ for the hiring manager, 2026-12-14):** plan approved. ZIP limit 50 MB (and 200 files): the Worker's 128 MB memory, not the 100 MB request limit, sets it. Import is allowed on Open, On hold, Filled and Closed roles; on Filled and Closed roles a row with no outcome is skipped with the cause "no outcome; this role is closed". The Cloudflare account is on Workers Paid. Dates read as `YYYY-MM-DD` or `M/D/YYYY`; a row with an unreadable date or an unknown screening sort is skipped with its cause; an imported outcome's reason is `Imported: “<file value>”`; the preview records `candidate.import_previewed` with counts only.

**Never:** a Google Drive connection; text extraction or search (story 2.5: it sets `.odt` not searchable — this story only keeps `.odt` out of preview and marks it "Not searchable" on the profile); a "Match columns" step; Top candidate from an import; attaching files to existing applications; real applicant data in the repository; any Neon or Cloudflare call.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E02-REQ-33 | Role status | Import into Draft; Open; Closed with a no-outcome row | Draft refused; Open accepted; Closed accepts rows with an outcome, skips the other "no outcome; this role is closed" | — |
| E02-REQ-57 | Stages | "Questionnaire sent", "Video intro received" | Each matched to a role stage; exact name (any case) pre-selected | Unchosen menu blocks Next |
| Match outcomes | Outcomes | "Not selected", "Hired" | Matched to Declined, Hired; "No outcome" option | — |
| E02-REQ-34, Nothing saved early | Cancel | Upload, cancel at review | Zero applications, zero documents | — |
| E02-REQ-35 | Bad rows | No name; stage "On ice" left unmatched | Skipped: "no name"; "stage “On ice” not matched" | — |
| E02-REQ-58 | Linking | Email of an existing person; email already in role; same email twice in file | Linked (Same person + other role); skipped "already in this role" (twice: second row) | — |
| E02-REQ-36, E02-REQ-07 | Confirm | Role on setup version 2 | Applications marked Imported, on version 2, with stage and outcome | DB failure: nothing kept, step 3 shows "Nothing was imported. Try again." |
| E02-REQ-62 | Ratings | Advance, Maybe, Pass, blank | Strong, Maybe, Not a fit, unrated | Other value: row skipped with cause |
| E02-REQ-65, No decision date | Dates | Declined + 2025-05-01; Declined + blank | decided_at 2025-05-01; import time | Unreadable date: row skipped with cause |
| E02-REQ-63 | Either order | Sam Rivera, Victoria Perri-Buechner; "Sam Rivera resume.pdf", "sam_rivera-cover.docx", "Perri-Buechner, Victoria - Resume.pdf" | First two → Sam, third → Victoria | — |
| E02-REQ-64, Hand-match | Unmatched | "victoria-buechner-original-application.HTML" | Listed unmatched, menu starts on "Leave out", offers only this import's candidates; assigned → attached at confirm | Server refuses the whole confirm when an assignment names a non-unmatched file or a non-created row |
| E02-REQ-69, Left-out files | Several | Ana Cruz, Ana Cruz Diaz; "Ana Cruz Diaz - Resume.pdf"; "Sam Riverado.pdf"; both left out | Both unmatched, the first listing both candidates first; nothing stored | — |
| E02-REQ-66 | Refused | "intro.mp4", 30 MB PDF | Skipped with cause; not attached | — |
| E02-REQ-67, Empty Indeed page | HTML | Page with script, style, markup; page with only markup | "… (Indeed application).txt", plain visible text; second skipped "no visible text" | — |
| E02-REQ-20, E02-REQ-68 | .odt | Upload .odt on profile; .odt in ZIP; upload .html on profile | .odt attached both ways, Download only, "Not searchable"; .html refused | — |
| New applications only | Duplicate row's file | File for a row skipped as duplicate | Unmatched (that row is no candidate); never attached to the existing application | — |
| ZIP limits | Too big | ZIP over the limit; 201 files | Refused at step 1, before preview | Server refuses again at confirm |
| One file fails | Storage | Adapter fails on one file | That file skipped "couldn't be stored"; applications and other files kept | — |
| E02-REQ-43, E02-REQ-50, E02-REQ-42 | Who | Interviewer; admin | Interviewer refused and recorded; admin allowed; `candidate.imported` + `document.uploaded` events | — |

</frozen-after-approval>

## Code Map

- `src/core/document-types.ts` -- add `.odt` (`application/vnd.oasis.opendocument.text`, PK magic, "an OpenDocument text file"), `DOCUMENT_ACCEPT`, `DOCUMENT_HINT`/`TYPE_MESSAGE` ("PDF, Word, OpenDocument, text, JPEG or PNG"); add `isSearchableType` (false for `.doc`, `.odt`) for the profile badge. `isPreviewable` unchanged.
- `src/core/schema.ts:132` -- CHECK list built from `documentMediaTypes`; `drizzle-kit generate` emits the drop/re-add. Journal tag must become `0007_odt_documents` (0004 is a gap; idx 6 would otherwise name it 0006).
- `src/hiring/candidates.ts` `addCandidateTx` -- reuse with `origin: "imported"`, `allowSamePerson: true`; add optional `stageId`, `rating`, `outcome {value, reason, decidedAt}` overrides set on insert. `HiringInputError("duplicate_application")` = duplicate.
- `src/access/documents.ts` `uploadDocument` -- the per-file store path; reuse as is for import files.
- `src/access/index.ts` `withAccess`/`assertAccess`; `src/access/roles.ts` `permissionFirst`, `hiringResult`.
- `src/identity/permissions.ts` -- add `candidate.import` to the hiring-manager list.
- `app/applications/[applicationId]/documents/route.ts` -- pattern for the import route (same-origin, session, content-length, JSON `ActionResult`).
- `app/(staff)/roles/[roleId]/page.tsx` -- add **Import CSV** button (and in the empty state) for `candidate.import` on roles past Draft.
- `app/(staff)/roles/ui.tsx`, `badges.tsx`, `documents-card.tsx` -- buttons, ErrorBox, chips, drop target styles to reuse; documents card gets the "Not searchable" badge and no preview for `.odt`.
- `tests/integration/helpers.ts`, `tests/integration/documents.test.ts` -- fixtures and the memory file store / failing adapter pattern.
- `tests/e2e/documents.spec.ts`, `roles.spec.ts` -- sign-in and role setup helpers to copy.

## Tasks & Acceptance

**Execution:**
- [x] `package.json` -- add `fflate@0.8.4` -- ZIP listing (browser) and per-file inflate (server), per the arch Stack table.
- [x] `src/core/document-types.ts`, `src/core/schema.ts`, `db/migrations/0007_odt_documents.sql` + meta -- `.odt` type and generated migration replacing `document_media_type_allowed` -- E02-REQ-20, E02-REQ-68.
- [x] `src/core/html-text.ts` -- `htmlToText` per AD-23 -- E02-REQ-67.
- [x] `src/core/import-format.ts` -- pure, browser-safe: import columns, CSV parser (RFC 4180, BOM, CRLF, quoted commas/newlines), header aliases, date parser (`YYYY-MM-DD`, `M/D/YYYY`; stored 12:00 UTC), sort map, name normalizing and forms, `matchFile`, ZIP entry rules (base name, `__MACOSX/`, dot files, folders), limits -- one rule set for browser and server.
- [x] `src/hiring/import.ts` -- `previewImportTx` (reads only: role, persons by email, existing applications; returns rows with status, stage, outcome, rating, date, linked person + other roles, and `files {matched, unmatched, skipped}`) and `importCandidatesTx` (re-runs preview inside the transaction with locks, creates via `addCandidateTx`, returns application id per row index).
- [x] `src/access/import.ts` -- `previewImport` (event `candidate.import_previewed`: role id, counts) and `confirmImport` (validates assignments, `withAccess` → `candidate.imported` with created ids and counts, then each file via `uploadDocument`, HTML through `htmlToText`, failures listed as skipped).
- [x] `app/imports/[roleId]/route.ts` -- POST multipart `step=preview|confirm`; same-origin, session, content-length cap (ZIP limit + 2 MB), one CSV, at most one ZIP.
- [x] `app/(staff)/roles/[roleId]/import/page.tsx` + `import-wizard.tsx` -- the four steps (E02-UX-79..88), files table in step 3 (matched / unmatched with menu starting "Leave out", ambiguous candidates first / skipped with cause), "Download the import columns" CSV header, Cancel import, Back keeps choices; interviewer gets `<Refused />`.
- [x] `app/(staff)/roles/[roleId]/page.tsx`, documents card -- Import button; `.odt` "Not searchable", Download only.
- [x] `tests/fixtures/drive-folder.ts` -- synthetic 64-file flat folder and matching CSV built in code (no binaries committed): both name styles, Perri-Buechner/Buechner, .pdf .docx (incl. 2 "Google Docs" exports) .odt .txt .jpg and 33 `.HTML` pages.
- [x] `tests/integration/import-format.test.ts`, `html-text.test.ts`, `import.test.ts`, `document-types.test.ts` -- every matrix row as an integration test; failing adapter for "One file fails".
- [x] `tests/e2e/import.spec.ts` -- stage + outcome matching, review with ratings, dates, files, hand assignment of the Victoria page, confirm, profile shows documents; column download; second import skips duplicates.
- [x] `README.md` -- Import section, `.odt`, new permission and events.

**Acceptance Criteria:**
- Import columns: WHEN the hiring manager opens the import page, the page shall list name, email address, phone, source, stage, outcome, decision date and screening sort, and download them as a CSV header.
- Preview shows ratings and dates, Preview shows files, Preview shows skipped files: WHEN the review step shows, it shall list each row's rating and decision date, each matched file with its candidate, each unmatched file with a menu, and each skipped file with its cause.
- WHEN the import finishes, step 4 shall show "n candidates imported into <role>, marked Imported. k rows skipped." with file counts and a link to the candidate list.

## Implementation Notes

- Environment (2026-12-14): `npm ci` done; local Postgres 16 running with role `hd`/`hd` and databases `hiring_dashboard_dev`, `_test`, `_e2e`. Chromium is preinstalled at `/opt/pw-browsers` (build 1243); never run `playwright install`; run e2e with `--trace off`, pointing Playwright at the installed build through an uncommitted scratch `PLAYWRIGHT_BROWSERS_PATH` symlink folder if it wants another build. Do not commit or push; make no Cloudflare or Neon calls; the builder session does those.
- Migration `db/migrations/0007_odt_documents.sql` (journal idx 6, snapshot `meta/0007_snapshot.json`): drops and re-adds `document_media_type_allowed` with `.odt`; sha256 `d71960a7b47d2afcd1bc566952b2655785ba1d2264e9fd7c969a48df9fcaf0dd`. Not applied to Neon (BMad HQ applies it after merge).
- Cloudflare check (docs, 2026-12-14): request bodies are capped by the zone's plan (Free/Pro 100 MB, Business 200 MB; workers.dev 100 MB), but an isolate has 128 MB of memory, so the ZIP limit is 50 MB (decision above). Workers Paid confirmed by the hiring manager.
- Decisions where the plan was silent: an empty stage or outcome column counts as absent; blank stages among named ones show as "(no stage)" and need a choice; skip causes also cover an invalid email and over-long fields.
- Verification by the builder session after review fixes: typecheck and lint clean; `npm test` 306 passed; `npm run e2e -- --trace off` 13 passed (Playwright pointed at the preinstalled Chromium 1243 through an uncommitted `PLAYWRIGHT_BROWSERS_PATH` symlink folder). The typography spec now also checks the import page.
- **2026-12-14, Neon migrated (after merge, 2b9c6ea).** The hiring manager applied `0007_odt_documents` (sha256 d71960a7…, journal idx 6, `when` 1797274640986) by hand in the Neon SQL Editor, on branch `production`, database `neondb`. That is the origin of the preview's Hyperdrive `hiring-dashboard-preview`; the 2.4 builder confirmed it read-only through the Cloudflare and Neon APIs. BMad HQ guided the steps. Before: ids 1-6 in `drizzle.__drizzle_migrations`. Applied in one transaction: the drop and re-add of `document_media_type_allowed` with `application/vnd.oasis.opendocument.text`, plus the migrations row. After: id 7 with hash d71960a7, and the check definition ends with the OpenDocument type. No other writes. The agent sessions could not apply it because their permission checks blocked fetching the Neon connection details, so it was run by hand.
- **2026-12-14, duplicate 0007 record removed.** Before applying 2.5's 0008, the before-check showed 8 rows: 0007 had been run a second time, which re-created the identical `document_media_type_allowed` check and added a duplicate migrations row (id 8, same hash and `when`). The hiring manager deleted only that row (`WHERE id = 8 AND hash = 'd71960a7…'`, 1 row). Re-check: 7 rows ending at id 7, and the check still includes the OpenDocument type. 0008 then went in as id 9, because the id sequence does not reuse 8. Drizzle compares hashes and `when`, not ids.
- **2026-12-14, preview check (hiring manager).** After #18 deployed and 0007 was applied, the hiring manager ran all seven Safari preview checks with the real Assist AI CSVs and Drive ZIPs (Engagement & Resources Director and Worship Director) and all passed: stage and outcome matching, hand assignment of the unmatched files, skipped-file causes (.pages), the re-import duplicate skip, and the interviewer refusal. Story accepted.

## Plan Change Log

## Review Triage Log

Pass 1 (quick lens, 2026-12-14): 8 findings: high 0, medium 3, low 5, false 0, maybe-false 0. 6 patched, 2 rejected.

| # | Finding | Verdict | Route | Evidence / action |
|---|---------|---------|-------|-------------------|
| 1 | `NotSearchableBadge` click toggles the tip shut after hover/focus opened it (E02-UX-39a "on tap") | medium | patch | `onClick={() => setOpen((o) => !o)}` runs after `onMouseEnter`/`onFocus` set it open. Click now opens only. |
| 2 | Step 1: a ZIP error disables Next with no way to clear it; the ZIP is optional | medium | patch | `disabled={… (step === 1 && zipError !== null)}`; Remove renders only when `zip` is set. A clear control is added beside the error. |
| 3 | Confirm keeps the FormData/File and a copied ZIP alive through the file loop, about 2× the ZIP against 128 MB | medium | patch | `route.ts` holds `form` and `zipFiles[0]` while `confirmImport` loops. References are dropped before confirm; a near-limit ZIP stays a preview-check item. |
| 4 | `planFiles` skips a second file with the same base name, a cause outside AD-22's list | low | reject | The real ZIP is one flat `Applications/` folder; the file is listed with its cause, never silent. A fix means re-keying assignments by path: more than a direct correction for an unlikely case. Reported to BMad HQ. |
| 5 | `htmlToText`: an unclosed `<head>` drops the whole page | low | patch | `dropElement` returns `out` when no close tag follows. `head` now ends at `<body`. |
| 6 | `htmlToText`: adjacent table cells glue together | low | patch | Every tag outside `BLOCK` is replaced with `""`. `td`/`th` now give a space. |
| 7 | Step 1 file count includes `__MACOSX/` and dot files | low | patch | `zipFileCount` filters only folders. Now uses `zipFiles()`. |
| 8 | A duplicate added between preview and commit shows the `duplicate_application` message, not "Nothing was imported" | low | reject | The transaction rolls back (correct), and the message names the conflict, which is more useful. The window is narrow, and the matrix's "Nothing was imported" covers database failures, not refusals. |

## Design Notes

- Request shape: preview sends CSV + choices + the ZIP's entry list (names, uncompressed sizes) read in the browser by fflate, so the ZIP travels once. Confirm sends CSV + ZIP + choices + `assignments {fileName: rowIndex}`; the server lists the ZIP itself and ignores the browser's list.
- Outcome rows store `outcome_reason` = `Imported: “<file value>”` (the column is required with an outcome).
- One `candidate.imported` event inside the creation transaction carries created application ids and row counts plus planned file counts (matched, hand-assigned, left out, skipped at preview); per-file results are the `document.uploaded` events.
- Real file shapes (BMad HQ, 2026-12-14; fixtures copy them, no real data): every ZIP entry sits under a top-level `Applications/` folder (match on the base name); ZIP name `Applications-<timestamp>-1-001.zip`; `.jpeg` as well as `.jpg`; a second ZIP holds a `.pages` file (skipped with its cause). CSV header exactly `name,email address,phone,source,stage,outcome,decision date,screening sort`; blank emails, Indeed relay addresses (`conversation-…@indeedemail.com`), one mixed-case email, trailing newline; stages New, Screened, Questionnaire sent, Questionnaire received, Video intro sent, First interview, Closed; outcome blank or Declined; dates `YYYY-MM-DD` or blank. Unmatched cases to reproduce: short surname on the HTML page, a nickname ("samuel-…" vs "Sam"), a generic name ("Profile.pdf"); some rows have no files.
- The ZIP is inflated one entry at a time (`unzipSync` with a single-entry filter) and each entry is released after its upload, to stay inside the Worker's 128 MB.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean
- `npm test` -- expected: all pass, including the new import, html-text and document-type tests
- `npm run e2e -- --trace off` -- expected: all specs pass (Playwright pointed at `/opt/pw-browsers` build 1243 through an uncommitted `PLAYWRIGHT_BROWSERS_PATH` symlink folder if the pinned build is missing)
- `sha256sum db/migrations/0007_odt_documents.sql` -- reported to BMad HQ

**Manual checks (if no CLI):**
- Safari at the preview, with the real Assist AI CSV and the "Applications" ZIP (hiring manager, after merge).
