---
title: 'Every document in the profile'
type: feature
ticket: '2'
created: '2026-12-14'
status: done
baseline_revision: 'd433b28356db1eed00726ac32a6a7a0d364ceda9'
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
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E02-REQ-11, E02-REQ-16, E02-REQ-17, E02-REQ-18, E02-REQ-19, E02-REQ-20, E02-REQ-53, E02-REQ-59, E02-REQ-60, E02-REQ-61, E02-REQ-42, E02-REQ-43, E02-REQ-50; INV-1, INV-6, INV-9, INV-10; OKR-3

**Problem:** A candidate profile holds no documents, so resumes and letters still travel as email attachments (OKR-3).

**Approach:** Add `document` and `application_document` (migration 0004), a file adapter in `src/platform/files.ts` (R2 binding `DOCUMENTS`, disk locally, memory in tests), access functions that check `document.manage` / `candidate.view` and record audit events, a one-file-per-request upload route, a signed 5-minute `/files/<token>` route, and a Documents card with viewer on the profile, a resume field on Add candidate, and a document count on the role's candidate list.

## Boundaries & Constraints

**Always:** INV-1 (Shared by choice), INV-6 (Kept one year), INV-9 (Every access recorded), INV-10 (Data protected). Files reached only through `src/platform/files.ts`; object keys `documents/<documentId>`; no bucket address in any page or response (AD-16). Links issued only after the `candidate.view` check and the `document.previewed`/`document.downloaded` event; lifetime 300 s. Upload and removal check `document.manage` (hiring manager, admin); interviewer attempts refused and recorded. Audit details hold only ids, enum values and counts — never file names (AD-15). Removal sets `removed_at`; the row and the stored object stay (E06 purges). Limit 26,214,400 bytes; types by extension and first bytes: `.pdf`, `.docx`, `.doc`, `.txt` (UTF-8, no NUL), `.jpg`/`.jpeg`, `.png`. Storage failure saves no record.

**Decisions (BMad HQ for the hiring manager, 2026-12-14):** plan approved. Viewing a profile's document list records no event of its own (application.viewed covers it). Inline PDFs may drop the CSP sandbox if Chrome's viewer refuses it; nosniff and the checked type stay. Cloudflare: the hiring manager enabled R2; the builder creates the private bucket `hiring-dashboard-documents-preview` (r2.dev off, no custom domain) and sets `FILE_LINK_SECRET` on `hiring-dashboard-preview` through the API with a fresh random value never printed or committed; no other Cloudflare change.

**Never:** text extraction, `document_text`, the "Not searchable" badge or search (story 2.5); purge or deleting removed objects (E06); notes, ratings, stage moves or the history view (story 2.3); import ZIP (story 2.4); a public bucket, r2.dev URL or presigned R2 URL; changes to Cloudflare or Neon without BMad HQ's approval.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E02-REQ-11 | Resume on add | Add candidate with a PDF resume | New application has the resume as its first document | Refused resume type/size: field error, nothing saved; storage failure after the add: profile opens with an upload-failed notice |
| E02-REQ-16, E02-REQ-17 | Several at once | Resume.pdf, Cover letter.docx, Reference.pdf | Three documents, three `document.uploaded` events | — |
| E02-REQ-20, E02-REQ-60 | Mixed upload | Above plus 60 MB video, .exe, .exe renamed .pdf | Three attach; one error lists the three refused files with causes | Each file is its own request |
| E02-REQ-20 | Word 97 | `.doc` with `D0 CF 11 E0` | Attached and downloadable | — |
| E02-REQ-59 | Storage refuses | Adapter `put` throws | UX-43 message; zero `document` rows | DB failure after put: object deleted best effort |
| E02-REQ-18 | Preview | Open PDF, PNG; open .docx | PDF in an iframe and PNG in an img in the viewer; Word shows "Preview isn't available for this file type." and Download | — |
| E02-REQ-19 | Link expiry | Link used at t+0 and t+301 s | First streams the file; second 410/refused | Bad signature, removed document: refused |
| E02-REQ-53 | Remove | Remove a duplicate resume | Hidden from the profile, object still stored, `document.removed` event, `document_removed` history row | Already removed: not found |
| E02-REQ-61 | Count | Role list after 3 uploads then 1 removal | Count 3, then 2 | — |
| E02-REQ-43 | Interviewer | Upload or remove; download | Upload/remove refused (403) and recorded; download allowed | — |
| E02-REQ-50, E02-REQ-42 | Admin | Admin uploads, downloads, removes | Allowed, matching audit events | — |

</frozen-after-approval>

## Code Map

- `src/access/index.ts` -- `withAccess`, `assertAccess`, `Actor`; reuse unchanged.
- `src/access/roles.ts` -- `permissionFirst`, `hiringResult`, `FORBIDDEN_MESSAGE`; `getRole` gains `documentCounts`.
- `src/access/candidates.ts`, `src/hiring/candidates.ts` -- pattern to copy; `appendHistoryTx` writes history; do not edit beyond imports (2.3 edits them).
- `src/identity/permissions.ts` -- add `document.manage` to `HIRING_MANAGER` (admin inherits).
- `src/core/schema.ts` -- add `document` (Core, belongs to `person`); `src/hiring/schema.ts` -- add `application_document`.
- `src/hiring/model.ts` -- `historyKinds` already has `document_added`, `document_removed`.
- `src/platform/db.ts` -- `getCloudflareContext` pattern for the R2 binding.
- `src/identity/session.ts` -- `staffSessionFrom(headers)` for route handlers.
- `app/(staff)/roles/[roleId]/applications/[applicationId]/page.tsx` -- shared with 2.3: add one fetch and one `<DocumentsCard>` only.
- `app/(staff)/roles/[roleId]/page.tsx` -- add a Documents count column.
- `app/(staff)/roles/[roleId]/add-candidate-dialog.tsx`, `app/(staff)/roles/actions.ts` -- resume field.
- `app/(staff)/roles/ui.tsx` -- `Dialog`, `ErrorBox`, button classes; reuse.
- `tests/integration/helpers.ts` -- `resetDatabase` truncates the new tables; `nonIdDetails` checks audit details.
- `tests/e2e/roles.spec.ts` -- `signIn`, `addUser` patterns for the new e2e spec.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/schema.ts`, `src/hiring/schema.ts`, `db/migrations/0004_documents.sql` -- tables per arch-epic (media type check, size ≤ 26,214,400, unique `storage_key`, index `application_id`); generate with drizzle-kit -- 0004 reserved for this story.
- [x] `src/core/document-types.ts` -- pure `checkDocumentFile(name, size, head)` → media type or refusal reason; `acceptsByName(name, size)` for the browser pre-check -- one rule set for client and server.
- [x] `src/platform/files.ts` -- `FileStore` (put/get/delete), `getFileStore()`: R2 `DOCUMENTS` on Workers (error if missing), disk `.data/files` in Node, `setFileStoreForTests`, `memoryFileStore()` -- AD-11, AD-16.
- [x] `src/core/file-link.ts` -- HMAC-SHA256 sign/verify of `{d, disp, exp, u}` with `FILE_LINK_SECRET` (Web Crypto); missing secret fails closed.
- [x] `src/hiring/documents.ts` -- `attachDocumentTx`, `removeDocumentTx`, `listDocumentsTx`, `documentCountsTx(roleId)`, `documentForLinkTx`; history `document_added`/`document_removed` with `subjectId`.
- [x] `src/access/documents.ts` -- `uploadDocument`, `removeDocument`, `listDocuments`, `issueDocumentLink(actor, id, disp, now)`, `openDocumentLink(token, now)`.
- [x] `src/identity/permissions.ts`, `src/access/roles.ts` -- `document.manage`; `documentCounts` on `RolePage`.
- [x] `app/applications/[applicationId]/documents/route.ts` -- POST one multipart file; same-origin check; session; JSON `ActionResult`.
- [x] `app/files/[token]/route.ts` -- GET stream with `Content-Type`, `Content-Disposition` (RFC 5987 name), `Cache-Control: private, no-store`, `nosniff`, `Content-Security-Policy: sandbox`.
- [x] `app/(staff)/roles/[roleId]/applications/[applicationId]/documents-card.tsx`, `document-viewer.tsx`, `document-actions.ts` -- card, drop target, per-file XHR progress, refused list, remove dialog (UX-49), viewer (UX-44..47), server actions for links and removal.
- [x] profile `page.tsx`, role `page.tsx`, `add-candidate-dialog.tsx`, `actions.ts`, `next.config.ts` (server action body limit 26 MB) -- wire-up.
- [x] `wrangler.jsonc`, `cloudflare-env.d.ts`, `.dev.vars.example`, `README.md` -- `DOCUMENTS` binding (preview bucket), `FILE_LINK_SECRET`, Cloudflare steps.
- [x] `tests/integration/documents.test.ts`, `tests/integration/document-types.test.ts`, `tests/integration/helpers.ts`, `tests/integration/setup-env.ts` -- matrix rows except the e2e ones, fixed clock, failing adapter, audit-detail check.
- [x] `tests/e2e/documents.spec.ts`, `playwright.config.ts` -- resume on add, mixed upload, viewer, remove and count, interviewer refusals in the access log.

**Acceptance Criteria:**
- WHEN any page or API response is rendered, the hiring dashboard shall contain no R2 host or bucket name.
- WHEN a link's token is altered, the `/files` route shall refuse it.
- The integration test for the 0004 migration shall pass from an empty database.

## Implementation Notes

- Environment (2026-12-14): local Postgres 16 is running with role `hd`/`hd` and databases `hiring_dashboard_dev`, `_test`, `_e2e`; `node_modules` is installed. Chromium and Playwright are preinstalled: never run `playwright install`; run e2e with `--trace off`. Make no Cloudflare or Neon calls; the builder session does the Cloudflare steps. Do not commit or push. Preview bucket name for `wrangler.jsonc`: `hiring-dashboard-documents-preview` (env `preview`); the top-level production entry may use `hiring-dashboard-documents`.

- Build notes (2026-12-14, builder session):
  - CSP: Chrome for Testing 158 renders an inline PDF in an iframe under `Content-Security-Policy: sandbox`, so every `/files` response keeps the sandbox; the Design Notes allowance to drop it for inline PDFs was not used.
  - The Documents card sends the chosen files one request at a time, in the order chosen, so the documents keep that order (each file is still its own request with its own progress row).
  - Add candidate: an empty file input reaches the server action as a zero-byte file, so zero bytes means "no resume"; the browser pre-check refuses a chosen empty file.
  - `src/http/same-origin.ts` (upload route's same-origin check) and `src/http/content-disposition.ts` (RFC 5987 name) are small helpers beside the routes; `tests/integration/document-types.test.ts` also covers the file link and both helpers.
  - E2E ran green (10/10) against the preinstalled Chromium build 1243 through a temporary, uncommitted config override (`launchOptions.executablePath`), because the installed `@playwright/test` expects build 1259; `npm run e2e` as written fails to launch a browser in this container until the versions match. `npm run build:worker` also succeeds.
  - Not done here (builder session's Cloudflare steps): create the private bucket `hiring-dashboard-documents-preview`, set `FILE_LINK_SECRET` on `hiring-dashboard-preview`, run migration 0004 on the preview database.

- Cloudflare steps (2026-12-14, approved by BMad HQ for the hiring manager): (1) the hiring manager enabled R2 and created the private bucket `hiring-dashboard-documents-preview` (ENAM, Standard) in the dashboard; the builder's create call found it existing and verified r2.dev public URL disabled, no custom domains, no CORS. (2) The builder set `FILE_LINK_SECRET` (48 random bytes, base64, never printed) on `hiring-dashboard-preview` through the API: version 704a7917-0380-4252-814b-2ffadf5357c3 became a41ee643-928f-4f29-86a1-70b8efe0edcd (deployment bc7f2b32-91f9-482c-9402-46c2fa3101dc), same bundle etag and runtime, only the secret binding added. (3) `DOCUMENTS` binding is in `wrangler.jsonc`. Still to do after merge: run migration 0004 on the preview database.
- Verification by the builder session: typecheck and lint clean; `npm test` 213 passed; e2e 10 passed (run with a throwaway config pointing Playwright at /opt/pw-browsers/chromium, because the installed Chromium build differs from the Playwright pin in this container).

- Merge with main after story 2.3 (PR #9, ec14df9), as BMad HQ directed: the migration is regenerated as `0006_documents` (journal idx 5, prevId = 2.3's `0005` snapshot; the plan's "0004" now means this file), and `drizzle-kit generate` reports no drift. The Documents card takes 2.3's `order-2` slot in the stacked layout. 2.3's History card now names the file: "uploaded <file>" / "removed <file>" (E02-UX-63 restricts only note text; the mockup shows file names), with an integration check and an e2e check that both entries reach the history (E02-REQ-32). After the merge: typecheck and lint clean, `npm test` 245 passed (22 files), e2e 11 passed.
- **2026-12-14, Neon migrated (after merge, c19e5c3).** Applied `0006_documents` (sha256 0c711943…, journal idx 5, `when` 1797269722403) to the Neon `production` branch (`neondb` on `ep-summer-morning`, the origin of the preview's Hyperdrive `hiring-dashboard-preview`, re-checked through the Cloudflare API) over Neon's HTTPS SQL endpoint, in one transaction: its 10 statements plus the `drizzle.__drizzle_migrations` row `drizzle-kit migrate` writes. Before: ids 1-5 matching the hashes of 0000, 0001, 0002, 0003 and 0005; only 0006 pending. After: ids 1-6; `document` and `application_document` present and empty, with checks `document_media_type_allowed`, `document_size_bytes_range`, `document_removed_by_with_removed_at` and the unique index `document_storage_key_idx`; `audit_event_append_only` trigger still present. No seeding or other writes. Applied by the story 2.1 session with the hiring manager's approval; connection details came from the Neon API and were never printed or stored.
- **2026-12-14, preview check (hiring manager).** On the deployed preview, after migration 0006, the hiring manager ran the plan's preview checks. All passed except step 3: in Safari a PDF showed a blank box in the viewer. Cause: `Content-Security-Policy: sandbox` on inline PDF responses stops Safari's built-in PDF viewer. Fixed in PR #13 (merge 6861dce): inline `application/pdf` responses from `app/files/[token]/route.ts` drop the sandbox directive and keep nosniff, private no-store and the 5-minute signed link. After that deploy, the hiring manager re-tested in Safari and the PDF opens in the viewer. Story accepted.

## Plan Change Log

## Review Triage Log

### Pass 1 (quick lens) — high 0, medium 3, low 4, false 0, maybe-false 0

| # | Finding | Verdict | Route | Evidence / action |
|---|---------|---------|-------|-------------------|
| 1 | `actions.ts` duplicate branch drops a chosen resume silently (E02-REQ-11) | medium | patch | `redirect(...notice=duplicate)` runs before the upload block; tell the user the resume was not attached |
| 2 | `?notice=upload_failed` shows UX-43 "nothing was saved" though the candidate was saved, for any failure cause | medium | patch | `DocumentsCard` seeds `storageFailed` from the flag; give the resume case its own message |
| 3 | `uploadDocument`: missing `DOCUMENTS` binding throws outside the storage try → generic 500, not UX-43 | low | patch | `getFileStore()` called before the `try`; move it inside |
| 4 | `/files` route: missing secret → bare 500 without private headers | low | patch | `verifyFileLink` throws, route has no catch; catch and answer 500 with `PRIVATE_HEADERS` |
| 5 | Add dialog: stale server `resume` error survives a newly chosen file | low | patch | `serverFields.resume` merged after `onChange`; hide it once the file changes |
| 6 | Upload route: no `Content-Length` (chunked) skips the early 413, whole body buffered | medium | patch | early check uses `?? "0"`; refuse a missing length with 411 |
| 7 | No test for the server-side resume refusal, the duplicate-with-resume branch, or `upload_failed` | medium | patch | e2e only uses `setup.exe` (stopped by the browser pre-check); add an e2e with a renamed `.exe` as `.pdf` and the duplicate case |

Pass 1 outcome: all seven patched by the implementer; full verification after the patches: typecheck and lint clean, `npm test` 214 passed (20 files), e2e 10 passed. Nothing deferred.

## Design Notes

- Upload is a route handler, not a server action, so the browser can show per-file progress (XHR) and send each file alone (E02-REQ-60). The browser pre-checks size and extension so a 60 MB file is refused without uploading; the server re-checks everything.
- Order in `uploadDocument`: permission → validate → `put` → transaction (attach + history + audit). Application missing or transaction fails → delete the object.
- `listDocuments` checks `candidate.view` and records no event of its own: the profile's `application.viewed` covers the view (INV-9), and the story lists no listing event.
- Count: `getRole` adds `documentCounts` from `documentCountsTx` instead of changing `listApplicationsTx`, to keep 2.3's merge clean.
- History rows carry the file name in `to_value` (history is purgeable); audit details carry `applicationId`, `personId`, `mediaType`, `sizeBytes` only.
- The `/files` route serves to the link holder without a session for its 5 minutes (AD-16); the event was written when the link was issued.
- If Chrome's PDF viewer will not render under `CSP: sandbox`, serve inline PDFs with no CSP sandbox but keep `nosniff` and the checked `application/pdf` type; record the choice.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean.
- `npm test` -- expected: all integration tests pass, including `documents.test.ts`.
- `npm run e2e -- --trace off` -- expected: all e2e specs pass, including `documents.spec.ts`.

**Manual checks (if no CLI):**
- After merge, on the preview: run migration 0004 on the preview database; drop three files and a 60 MB file; preview a PDF; reuse a download link after 5 minutes (refused, also signed out); remove a document and see the count drop; confirm the bucket has no public access.
