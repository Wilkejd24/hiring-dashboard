---
title: 'Every document in the profile'
type: feature
ticket: '2'
created: '2026-12-14'
status: in-progress
baseline_revision: 'd433b28356db1eed00726ac32a6a7a0d364ceda9'
route: full
route_source: auto
risk: high
review: ''
review_source: ''
lenses_ran: []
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
- [ ] `src/core/schema.ts`, `src/hiring/schema.ts`, `db/migrations/0004_documents.sql` -- tables per arch-epic (media type check, size ≤ 26,214,400, unique `storage_key`, index `application_id`); generate with drizzle-kit -- 0004 reserved for this story.
- [ ] `src/core/document-types.ts` -- pure `checkDocumentFile(name, size, head)` → media type or refusal reason; `acceptsByName(name, size)` for the browser pre-check -- one rule set for client and server.
- [ ] `src/platform/files.ts` -- `FileStore` (put/get/delete), `getFileStore()`: R2 `DOCUMENTS` on Workers (error if missing), disk `.data/files` in Node, `setFileStoreForTests`, `memoryFileStore()` -- AD-11, AD-16.
- [ ] `src/core/file-link.ts` -- HMAC-SHA256 sign/verify of `{d, disp, exp, u}` with `FILE_LINK_SECRET` (Web Crypto); missing secret fails closed.
- [ ] `src/hiring/documents.ts` -- `attachDocumentTx`, `removeDocumentTx`, `listDocumentsTx`, `documentCountsTx(roleId)`, `documentForLinkTx`; history `document_added`/`document_removed` with `subjectId`.
- [ ] `src/access/documents.ts` -- `uploadDocument`, `removeDocument`, `listDocuments`, `issueDocumentLink(actor, id, disp, now)`, `openDocumentLink(token, now)`.
- [ ] `src/identity/permissions.ts`, `src/access/roles.ts` -- `document.manage`; `documentCounts` on `RolePage`.
- [ ] `app/applications/[applicationId]/documents/route.ts` -- POST one multipart file; same-origin check; session; JSON `ActionResult`.
- [ ] `app/files/[token]/route.ts` -- GET stream with `Content-Type`, `Content-Disposition` (RFC 5987 name), `Cache-Control: private, no-store`, `nosniff`, `Content-Security-Policy: sandbox`.
- [ ] `app/(staff)/roles/[roleId]/applications/[applicationId]/documents-card.tsx`, `document-viewer.tsx`, `document-actions.ts` -- card, drop target, per-file XHR progress, refused list, remove dialog (UX-49), viewer (UX-44..47), server actions for links and removal.
- [ ] profile `page.tsx`, role `page.tsx`, `add-candidate-dialog.tsx`, `actions.ts`, `next.config.ts` (server action body limit 26 MB) -- wire-up.
- [ ] `wrangler.jsonc`, `cloudflare-env.d.ts`, `.dev.vars.example`, `README.md` -- `DOCUMENTS` binding (preview bucket), `FILE_LINK_SECRET`, Cloudflare steps.
- [ ] `tests/integration/documents.test.ts`, `tests/integration/document-types.test.ts`, `tests/integration/helpers.ts`, `tests/integration/setup-env.ts` -- matrix rows except the e2e ones, fixed clock, failing adapter, audit-detail check.
- [ ] `tests/e2e/documents.spec.ts`, `playwright.config.ts` -- resume on add, mixed upload, viewer, remove and count, interviewer refusals in the access log.

**Acceptance Criteria:**
- WHEN any page or API response is rendered, the hiring dashboard shall contain no R2 host or bucket name.
- WHEN a link's token is altered, the `/files` route shall refuse it.
- The integration test for the 0004 migration shall pass from an empty database.

## Implementation Notes

- Environment (2026-12-14): local Postgres 16 is running with role `hd`/`hd` and databases `hiring_dashboard_dev`, `_test`, `_e2e`; `node_modules` is installed. Chromium and Playwright are preinstalled: never run `playwright install`; run e2e with `--trace off`. Make no Cloudflare or Neon calls; the builder session does the Cloudflare steps. Do not commit or push. Preview bucket name for `wrangler.jsonc`: `hiring-dashboard-documents-preview` (env `preview`); the top-level production entry may use `hiring-dashboard-documents`.

## Plan Change Log

## Review Triage Log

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
