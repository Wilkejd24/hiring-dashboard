---
title: 'Find a candidate'
type: feature
ticket: 5
created: '2026-12-14'
status: done
baseline_revision: '03c5b3a35907e2238be8a10b15f6ebe73632064a'
route: full
route_source: auto
risk: medium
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

**Traces:** E02-REQ-37, E02-REQ-38, E02-REQ-39, E02-REQ-44, E02-REQ-45, E02-REQ-42, E02-REQ-43, E02-REQ-50; INV-1, INV-9, INV-10

**Problem:** Staff cannot find a candidate across roles, and document text (including scanned PDFs) is never read, so a word in a resume or reference letter finds nothing.

**Approach:** After each upload (and from a 15-minute sweep, which also picks up a backfill of earlier documents) extract text as the `system` actor: `.txt` decoded, `.docx` by mammoth, PDF by unpdf per page, and PDF pages under 20 characters sent to Google Cloud Vision `files:annotate` through `src/platform/ocr.ts` (at most 20 pages, 5 per call). Store it in `document_text` (migration 0008), and search names and emails (`ILIKE`) and note and document text (Postgres full text) behind `candidate.search`, from a header search box to a `/search` results page with snippets.

## Boundaries & Constraints

**Always:** INV-1 (Shared by choice), INV-9 (Every access recorded), INV-10 (Data protected). Every read goes through `src/access` (`withAccess`). `candidate.search` is granted to interviewer, hiring manager and admin. `candidate.searched` details hold only the role filter (`roleId` or null), the result application ids and a count, never the search words. `document.text_extracted` is recorded with the `system` actor and details of status, method, OCR page count and attempts only. Audit details hold only ids, enums and counts. Removed documents never match. Extracted text is reached only through search snippets behind `candidate.search`; no route serves the raw text. OCR text is untrusted: rendered as React text, never HTML. Only scanned PDF pages leave the app; images, Word and text never do. Tests never call Vision: they use a fake adapter and a recorded-response replay. Typography per DESIGN.md "App typography": sans only, no uppercase except the h1, no italic, nothing under 12px, semibold only under 14px.

**Never:** no change to S2's upload checks, preview or download behavior (extraction runs after the document is saved); no `.doc`, `.odt`, JPEG or PNG text reading (they are `not_searchable`); no app-level encryption of text; no import work (story 2.4); no Document AI unless Vision is deprecated; no Cloudflare or Neon calls from this build; no migration number other than 0008 until 2.4 merges.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E02-REQ-44 | Text PDF, Word, scanned PDF | Upload each | `searchable`; methods `text`, `text`, `ocr` (OCR replayed from a recorded response) | — |
| Scanned pages only | PDF: 3 text pages, 2 scanned | Extraction | Only pages under 20 characters go to OCR; method `mixed` | More than 20 scanned pages: first 20 only, 5 per call |
| E02-REQ-45 | PNG, `.doc`; OCR fails on a fully scanned PDF | Upload each | All three `not_searchable`; documents still saved and downloadable; profile shows "Not searchable" badge | Fully scanned PDF: OCR failure retried up to 3 attempts, then `not_searchable` |
| OCR fails, mixed PDF | OCR errors | Extraction | Text-layer pages `searchable`, method `text` | — |
| No OCR key | `GOOGLE_VISION_API_KEY` unset | Scanned PDF | `not_searchable`, no retry | Text pages still searchable |
| System actor | Extraction finishes | — | `document.text_extracted` with no user and `actor: system` | Missing stored file: retried, then `not_searchable` |
| Backfill | Documents uploaded before 0008 | Migration, then sweep | Each gets a `pending` row; the sweep extracts at most 5 per run | — |
| E02-REQ-37 | Search a name, an email, a note word, a document word | Valid query | Each finds its candidate | — |
| E02-REQ-38 | Search with and without a role | `role` set or empty | All roles, then only that role | Unknown role id: no results |
| E02-REQ-39 | Word only in the reference letter | — | Result line "In Reference letter.pdf" with the word highlighted | — |
| Removed | Word only in a removed document | — | No result | — |
| Minimum length | "S", then "Spanish" | Header box | "Type at least 2 characters." then results | No search runs and nothing is logged for under 2 |
| Snippets | Word in a resume and in Chad's note | — | "In Resume.pdf" and "In a note by Chad" lines, about 12 words, word highlighted | — |
| E02-REQ-43, Permission rows | Test interviewer searches | Same query | Same results and snippets as the hiring manager | — |
| Text is applicant data | No session, or a deactivated user | Search | Refused; `refused` event `candidate.searched` | — |
| E02-REQ-50, E02-REQ-42 | Admin searches; every search | — | Allowed; `candidate.searched` with role filter and result ids only | — |
| No results | No match | — | "Nothing matched "<query>"" and the E02-UX-96 explanation | Failure: "Search isn't working right now. Try again." |


**Decisions (hiring manager, via BMad HQ, 2026-12-14):** plan approved as written. Vision v1 `files:annotate` stays: the live discovery document (vision.googleapis.com, revision 20261211) lists `vision.files.annotate` with no `deprecated` flag while it flags retired fields, and Google's client-library proto (`@google-cloud/vision`) defines `BatchAnnotateFiles` → `/v1/files:annotate` without a deprecation option; Google's docs host was unreachable from the build container. (a) OCR failure on a PDF with no text layer retries up to 3 attempts, then `not_searchable`; (b) PDFs over 7.5 MB skip OCR; (c) unpdf 3.0.0, mammoth 1.13.1; (d) a query under 2 characters runs and logs nothing. Keep the cron entry in `wrangler.jsonc`. Renumber the migration only after BMad HQ says 2.4 merged.

**Decision (hiring manager, via BMad HQ, 2026-12-14, review pass 1 finding 3):** send Vision only the scanned pages. Before each call, build a temporary PDF that holds just that batch's scanned pages (at most 5) with pdf-lib 1.17.1, and apply the 7.5 MB OCR limit to that temporary PDF; the original PDF never leaves the app. This keeps AD-19's "only scanned PDF pages leave the app" true.

</frozen-after-approval>

## Code Map

- `src/access/index.ts` -- `Actor` gains `{ kind: "system", job: "text_extraction" }`; system events written with `actorUserId: null` and `details.actor: "system"` (no audit schema change). `withAccess` stays user-only.
- `src/access/roles.ts` -- `permissionFirst`, `hiringResult`; copy their pattern. `src/access/documents.ts` -- `uploadDocument` unchanged in behavior; the upload route schedules extraction.
- `src/identity/permissions.ts` -- add `candidate.search` to the list, `HIRING_MANAGER` and interviewer; `tests/integration/permissions.test.ts` table follows.
- `src/core/schema.ts` -- add `document_text` (Core; `search` generated `to_tsvector('english', coalesce(body,''))`, GIN). `src/hiring/schema.ts` `note.search` already exists with its GIN index.
- `src/hiring/documents.ts` -- `attachDocumentTx` also inserts the `pending` row; `listDocumentsTx` left-joins `document_text` for `textStatus`.
- `src/hiring/candidates.ts` -- export `versionsOf`, `currentVersionTx` for stage labels; `stageLabel`/`stageLabelText`, `outcomeLabel` reused.
- `src/platform/files.ts`, `src/platform/db.ts` -- `getCloudflareContext` pattern for the new OCR adapter's secret; tests swap adapters with a `set…ForTests` hook.
- `worker.ts` -- add `scheduled`; `tests/integration/stubs/open-next-worker.ts` and `worker-entry.test.ts` cover it.
- `app/(staff)/layout.tsx` -- header gains the search form. `app/(staff)/roles/[roleId]/applications/[applicationId]/documents-card.tsx` -- badge only.
- `app/applications/[applicationId]/documents/route.ts` -- `after()` starts extraction once the upload succeeds.
- `tests/integration/helpers.ts` -- `resetDatabase` truncates `document_text`; `nonIdDetails` checks audit details.
- `db/migrations/meta/_journal.json` -- drizzle-kit numbers by entry count (0004 is absent): rename the generated file to `0008_document_text.sql` and fix its journal tag.

## Tasks & Acceptance

**Execution:**
- [x] `package.json` -- add `unpdf@3.0.0` and `mammoth@1.13.1` exact (3.1.0 is two days old; arch allows 3.0.0); first test proves both import and run in Node, then `npm run build:worker` proves the Worker bundle.
- [x] `src/core/schema.ts`, `db/migrations/0008_document_text.sql` -- `document_text` per arch (status, method, body, search, attempts, ocr_pages, error_code, updated_at; checks on enums and `attempts >= 0`); append the backfill `INSERT … SELECT id, 'pending' FROM document ON CONFLICT DO NOTHING`.
- [x] `src/platform/ocr.ts` -- `OcrService.readPdfPages(pdf, pages)` (≤5 pages), `getOcrService()` null without `GOOGLE_VISION_API_KEY`; Vision call with `X-Goog-Api-Key` header (never in the URL or logs), `DOCUMENT_TEXT_DETECTION`, 30-second timeout, keeps only `fullTextAnnotation.text` per `context.pageNumber`; `setOcrServiceForTests`; `cloudflare-env.d.ts` and `.dev.vars.example` name the secret.
- [x] `src/core/text-extraction.ts` -- pure `extractText(bytes, mediaType, ocr)` → `{status, method, body, ocrPages, errorCode, retry}`: rules in Design Notes; positive list of readable types so `.odt` is `not_searchable` when 2.4 adds it.
- [x] `src/hiring/document-text.ts` -- `claimForExtractionTx(id)`, `claimSweepBatchTx(now, 5)` (`FOR UPDATE SKIP LOCKED`), `saveExtractionTx`; skips removed documents.
- [x] `src/access/text-extraction.ts` -- `extractDocumentText(documentId)` and `sweepPendingText(now)`: claim, read through `getFileStore()`, extract, save and record `document.text_extracted` in one transaction; never throws to the caller.
- [x] `src/core/job-token.ts`, `app/internal/text-sweep/route.ts`, `worker.ts`, `wrangler.jsonc` -- `scheduled` signs a 60-second HMAC job token with `FILE_LINK_SECRET` (separate message prefix from file links) and calls the app's own fetch with POST `/internal/text-sweep`; the route answers 404 to a missing or bad token; cron `*/15 * * * *` on the preview env.
- [x] `src/hiring/search.ts`, `src/access/search.ts` -- `searchCandidatesTx(tx, {q, roleId})` and `searchCandidates(actor, input)`; query rules in Design Notes; returns results plus the role list for the "In" menu.
- [x] `app/(staff)/layout.tsx`, `app/(staff)/search/page.tsx`, `app/(staff)/search/role-filter.tsx` -- header form (`role="search"`, GET `/search`, full row below 760px); results page per E02-UX-90..96 and the mockup; count in a polite live region.
- [x] `documents-card.tsx` -- "Not searchable" badge with the E02-UX-39a explanation on hover, focus and tap.
- [x] `tests/integration/text-extraction.test.ts`, `search.test.ts`, `ocr.test.ts`, `worker-entry.test.ts`, `permissions.test.ts`, `tests/fixtures/` (PDF builder, recorded Vision response) -- every matrix row except the e2e ones.
- [x] `tests/e2e/search.spec.ts` -- header box minimum length, results across roles, reference-letter and note snippets, interviewer gets the same results (captured email).
- [x] `README.md` -- search, text extraction, the sweep, the Vision secret and its launch-check item.

**Acceptance Criteria:**
- WHEN a document is saved, the hiring dashboard shall answer the upload before extraction runs, and extraction shall not change the upload's result.
- WHEN any staff page loads, the staff header shall show the candidate search box.
- WHEN the sweep runs, it shall extract at most 5 `pending` documents last touched over 5 minutes ago.
- IF the job token is missing, expired or forged, THEN `/internal/text-sweep` shall answer 404 and run nothing.

## Implementation Notes

- Environment (2026-12-14): `npm ci` done; local Postgres 16 running with role `hd`/`hd` and databases `hiring_dashboard_dev`, `_test`, `_e2e`. Chromium is preinstalled at `/opt/pw-browsers`; never run `playwright install`; run e2e with `--trace off`; if Playwright wants another browser build, point it at the installed one through an uncommitted scratch `PLAYWRIGHT_BROWSERS_PATH` symlink folder (see story 2.6's plan). No Cloudflare, Neon or Google calls; never read or print `GOOGLE_VISION_API_KEY`. Do not commit or push; the builder session does that.
- Built 2026-12-14 by a coding subagent; review fixes applied by the same agent. Beyond the plan's wording: `withAccess` passes the allowed user to `run` (Actor is now `UserActor | SystemActor`; 10 call sites updated, plus story 2.4's import after the merge); the Add candidate resume and the import's stored files also start extraction after the response (`src/http/after-response.ts` wraps `after()`); the access log shows system events as "System"; the typography e2e covers `/search`; OCR page count in audit details is the running total; a row whose earlier attempts never saved ends `attempts_exhausted`; note authors appear by full user name.
- Merge of origin/main (story 2.4, 2b9c6ea): migration renumbered to `0008_document_text` (journal idx 7, prevId = 0007 snapshot id; `drizzle-kit generate` reports no drift); kept 2.4's `NotSearchableBadge`, shown when `!isSearchableType(mediaType)` or `textStatus === "not_searchable"`; 2.4's journal test now finds 0007 by tag.
- Review pass 1: see Review Triage Log; finding 3 resolved by the hiring manager (option B, pdf-lib 1.17.1).
- **2026-12-14, Neon migrated (before merge of #20).** The hiring manager applied `0008_document_text` (sha256 50003683…, journal idx 7, `when` 1797277246093) by hand in the Neon SQL Editor, on branch `production`, database `neondb`, with BMad HQ guiding. It was applied before the merge on purpose, so the deploy found the table: the migration only adds, and earlier code ignores the table. Before: 7 rows ending at id 7 (0007), after a duplicate 0007 row was removed (see story 2.4's plan). Applied in one transaction: `document_text`, its checks, the foreign key, the two indexes, the backfill, and the migrations row. After: id 9 with hash 50003683 (the id sequence skipped 8), and `document_text` holds 4 rows, all `pending`. No other writes.
- **2026-12-14, preview check (hiring manager).** After #20 deployed (5fe97f9, 20:13 UTC; Cloudflare shows the `*/15 * * * *` cron), the hiring manager ran all nine Safari preview checks and all passed. This included a scanned PDF found by a word read by Google Vision, which was the first live Vision call. Story accepted.

## Plan Change Log

## Review Triage Log

**Pass 1 (quick lens, 2026-12-14; diff against `origin/main` after the 2.4 merge, since the baseline diff would include 2.4's code).** Verdicts: high 0, medium 2, low 5, false 0, maybe-false 0.

| # | Finding | Verdict | Route | Evidence / action |
|---|---------|---------|-------|-------------------|
| 1 | `/search` with no session or a deactivated user redirects in `requireStaffSession()` before `searchCandidates`, so no refused `candidate.searched` is written through the page | low | reject | Every staff page redirects this way; the session layer records refused sessions of inactive users (story 1.2), and the access-layer refusal is proven in `search.test.ts`. Adding a page-level audit write for anonymous GETs adds complexity for no user harm. |
| 2 | Unknown or malformed `role` adds `unknownRole: true` to `candidate.searched` details | low | patch | Frozen Always lists only role filter, result ids and count; fix is a deletion. Sent to the implementer. |
| 3 | `files:annotate` receives the whole PDF (all pages, once per batch of 5), not only the scanned pages | medium | intent_gap | Verified in `src/platform/ocr.ts` (`inputConfig.content: toBase64(pdf)` with a `pages` selector). The frozen Always ("Only scanned PDF pages leave the app") and AD-19 ("PDF bytes inline") have two readings. Escalated to the hiring manager via BMad HQ: A) keep and correct the wording, B) send a PDF of only the scanned pages (pdf-lib). Code not reverted: the fix either way is confined to the OCR path. **Resolved (hiring manager, 2026-12-14): option B** — a temporary PDF of only the scanned pages per call (pdf-lib 1.17.1), 7.5 MB limit on that PDF; recorded in the frozen decisions. |
| 4 | `runClaim` reads the stored file before the type check, so unreadable types download for nothing and a failed read makes them retry | medium | patch | Verified: `readStored` runs before `extractText`'s `READABLE_TYPES` check; Design Notes say other types are final at once. Sent to the implementer. |
| 5 | After-upload extraction runs in `waitUntil`, cut off about 30 s after the response on Workers; a long OCR loses an attempt | low | reject (README note added) | Real but rare: 1–5 page scans need one Vision call; the sweep finishes the rest within 15 minutes; only the document in progress at the cut-off uses an attempt (unclaimed import rows keep attempts 0). Changing the scheduling adds complexity; a README sentence states the behavior. |
| 6 | Name/email snippet uses JS `toLowerCase().includes` while ranking uses Postgres `ILIKE`; non-ASCII case folding can differ | low | reject | Only Turkish dotted I / ß-style names; the result still appears, just without an "In name" line. |
| 7 | Header search box does not show the current query on `/search` | low | reject | Layouts receive no `searchParams`; prefilling needs a client component with `useSearchParams`. The h1 shows the query; E02-UX-90 does not require prefill. |

## Design Notes

**Extraction.** `.txt` decode UTF-8; `.docx` `mammoth.extractRawText`; PDF unpdf text per page. A page is scanned when its whitespace-collapsed text is under 20 characters. The first 20 scanned pages go to OCR in calls of 5. Method: `text` (no OCR text), `ocr` (only OCR text), `mixed` (both). Body capped at 1,000,000 UTF-8 bytes. No text at all means `not_searchable`. Errors (store read, parse, OCR failure on a PDF with no text layer) retry: `attempts < 3` stays `pending`, else `not_searchable` with an `error_code`. No key and other types are final at once. The private-use characters U+E000 and U+E001 are stripped from bodies; they mark highlights.

**Claiming.** Upload path claims its row only while `attempts = 0`; the sweep claims rows `pending` with `updated_at` over 5 minutes ago. A claim adds 1 to `attempts` and sets `updated_at`, so the two never run the same row at once. No transaction is held during OCR.

**Search (AD-18).** `q` trimmed, 2–200 characters. Names and emails `ILIKE '%q%'` with `%`, `_` and `\` escaped; notes and searchable, not removed documents `search @@ websearch_to_tsquery('english', q)`. Step 1 ranks application ids (name or email hit first, then `ts_rank` total, then newest) with a limit of 50 and the optional role. Step 2 gets snippets for those ids with `ts_headline(…, 'StartSel=, StopSel=, MaxWords=14, MinWords=8, MaxFragments=1')`, at most 5 lines per result. The page splits on the markers into `<mark>` elements. Snippet labels: "In name", "In email", "In a note by <author>", "In <file name>".

**Vision request size and pages sent.** Each OCR call sends a temporary PDF built with pdf-lib from only that batch's scanned pages (pages renumbered 1..n, mapped back). The inline request limit is unconfirmed, so a temporary PDF over 7.5 MB is not sent (`error_code: ocr_too_large`, final). The text pages stay searchable.

**Recorded response.** `tests/fixtures/vision/` holds a `files:annotate` response shaped from Vision's v1 discovery schema (revision 20261211). No live call is possible here; the preview check is the first real call.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean
- `npm test` -- expected: all pass, including the new files
- `npm run e2e -- --trace off` -- expected: all pass (Chromium at `/opt/pw-browsers` via an uncommitted `PLAYWRIGHT_BROWSERS_PATH` symlink folder if the revision differs)
- `npm run build:worker` -- expected: builds with unpdf and mammoth in the bundle

**Manual checks (if no CLI):**
- Preview (hiring manager, Safari): upload a scanned PDF and a photo; after a reload the photo shows "Not searchable"; a word from the PDF finds the candidate across all roles with the PDF named; a test interviewer gets the same results.
