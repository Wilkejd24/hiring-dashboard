---
title: "Candidate profiles and notes: epic technical design"
template: arch-epic
label: "Epic Technical Design"
version: 1.2.0
status: final
created: "2026-12-14"
updated: "2026-12-14"
revision: "2026-12-14: AD-13 newest stage name (E02-UX-19); E02-REQ-62..65 (import ratings, ZIP documents, decision date) — AD-21, AD-22. 1.2.0 (2026-12-14): hiring-manager decisions on the Drive folder import — E02-OQ-8 closed (Indeed HTML saved as text, AD-23); .odt accepted everywhere (E02-REQ-20, E02-REQ-68); either-order name matching and hand assignment in the preview (AD-22, E02-REQ-63, E02-REQ-64, E02-REQ-66, E02-REQ-69)"
sources:
  - ../epic-candidate-profiles-and-notes.md
  - ../prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md
  - ../tickets/story-open-a-role-and-add-candidates.md
  - ../tickets/story-every-document-in-the-profile.md
  - ../tickets/story-notes-ratings-stages-and-history.md
  - ../tickets/story-bring-in-hires-under-way.md
  - ../tickets/story-find-a-candidate.md
  - ../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - ../../../prd-hiring-dashboard/prd-hiring-dashboard.md
  - "code: origin/main decb3b5"
  - "code: origin/claude/story-1-2-users-roles-access-log 857ced2 (in review)"
---

# Candidate profiles and notes: epic technical design

## Table of Contents

- [Context and inherited spine](#context-and-inherited-spine) — what this epic inherits; AD-4, AD-5, AD-6, AD-11
- [Codebase grounding](#codebase-grounding) — main and story 1.2 code this epic builds on; re-checks after 1.2 merges
- [Story seam contracts](#story-seam-contracts) — setup definition, operations, permissions, audit events, file and OCR adapters
- [Data schema and migrations](#data-schema-and-migrations) — tables per story, ER diagram, migration order
- [Component and state flows](#component-and-state-flows) — upload, download link, text extraction, application states
- [AI and probabilistic boundaries](#ai-and-probabilistic-boundaries) — OCR bounds, fallback and release gate
- [Invariants and decisions](#invariants-and-decisions) — AD-13 to AD-23, OCR choice (AD-19), decision date (AD-21), import matching (AD-22), Indeed HTML to text (AD-23)
- [Stack](#stack) — new dependencies and the OCR service
- [Spine impact and deferred](#spine-impact-and-deferred) — spine changes, story-ticket changes, build-time details
- [Open questions](#open-questions)

## Context and inherited spine

**Driving tickets:** the [epic ticket](../epic-candidate-profiles-and-notes.md) (E02-REQ-01 to E02-REQ-69; 62–69 added or revised 2026-12-14 for imports and OpenDocument text) and its [epic PRD](../prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md). Owns **Role setup (CAP-1)** for roles, flags and stages, and **Candidate record (CAP-2)**.

**Target:** **No attachments (OKR-3)** — Passable 3 or fewer documents emailed per hire, Good 0. This epic's bar: every document for a hire lives in its profile (E02-REQ-61), and the count is entered at close (E02-REQ-41).

**Binding invariants:** **Shared by choice (INV-1)**, **Kept one year (INV-6)**, **Every access recorded (INV-9)**, **Data protected (INV-10)**.

**Binding spine decisions** ([architecture spine](../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md)), read-only here:

| Decision | What it fixes for this epic |
|---|---|
| **One app, one database (AD-1)** | All work goes in `src/core`, `src/hiring`, `src/access`, `src/platform` |
| **One gate for applicant data (AD-4)** | Every read and change goes through `src/access/` with a permission check and an audit event |
| **Setup is versioned (AD-5)** | Stages are saved as a versioned definition; each application keeps its version; E04 extends the same definition |
| **Files are private (AD-6)** | Private bucket; 5-minute link only after the AD-4 check |
| **Cloudflare now, Google Cloud later (AD-9)** | Workers, R2, Neon through Hyperdrive |
| **Portable by design (AD-11)** | Files and OCR are reached only through `src/platform/` adapters |
| **No real applicants before the launch check (AD-12)** | Test data only until encryption, backups and restore are verified; the OCR service joins that check |

Local decisions start at **AD-13** (the spine's highest is AD-12; no sibling `arch-epic` exists).

## Codebase grounding

Read on `origin/main` (decb3b5) and on story 1.2's branch (857ced2, re-derived after review pass 1, not merged).

| Area | What exists | How this epic uses it |
|---|---|---|
| Database adapter | `src/platform/db.ts`: `getDb()` (Hyperdrive per request on Workers, a pool in Node); 1.2 adds `Tx` | Hiring operations take a `Tx` |
| Schema | `src/core/schema.ts` (Better Auth tables); 1.2 adds `audit_event` (append-only by trigger, `record_id` text, `details` jsonb) | Core tables (`person`, `document`, `document_text`) go in this file; hiring tables go in a new `src/hiring/schema.ts` |
| Migrations | Drizzle Kit, `db/migrations/`, `drizzle.config.ts` reads one schema file | `schema` becomes an array of both files (S1) |
| Data access layer (1.2) | `src/access/index.ts`: `Actor` (kind `user` only), `assertAccess`, `withAccess(actor, {permission, action, record, details}, run)` runs `run` and the `allowed` event in one transaction; refusals are recorded and throw `AccessRefusedError` | Every Epic 2 entry point is an `src/access/*.ts` function on this pattern |
| Permissions (1.2) | `src/identity/permissions.ts`: `role.manage`, `candidate.view`, `candidate.manage`, `note.write_own` exist; interviewer holds `candidate.view`, `note.write_own` | Add `document.manage`, `application.move`, `rating.set`, `candidate.import` (hiring manager, admin) and `candidate.search` (also interviewer) |
| Module direction (1.2) | ESLint: pages → `src/access` → domain modules → core → platform; `src/core` and `src/identity` never import `src/access`; pages never import `db`, `schema`, `audit` | S1 adds `src/hiring/**` to the "never import access" rule |
| Results | `src/core/result.ts`: `ActionResult<T>` = `{ok, data}` or `{ok:false, error:{code, message, fields?}}` | Every access function returns it |
| Worker entry | `worker.ts` wraps the OpenNext fetch (HTTPS redirect) | S5 adds a `scheduled` handler for the text sweep |
| Headers | `next.config.ts`: `nosniff`, no-referrer, HSTS, noindex | The file route adds its own headers (below) |
| Tests | Vitest integration against local Postgres; Playwright e2e with captured email | Adapters get in-memory fakes for tests (files, OCR) |

**Re-check when story 1.2 merges** (it is mid-rework):

1. The four reused permission names and the `withAccess` / `assertAccess` signatures still match.
2. A way to record a refusal decided inside a domain operation (note ownership, E02-REQ-24) — AD-20 proposes it.
3. A `system` actor for jobs with no signed-in user (text extraction now, E06 purge later) — AD-17.
4. The ESLint direction rule covers `src/hiring/**`.
5. Migration numbers: Epic 2 migrations follow 1.2's last (`0002` today).

## Story seam contracts

### Setup definition (AD-13) — `src/hiring/setup-definition.ts`

The spine's "Role definition format" contract. One Zod schema, used by the server and the stage editor.

```ts
// formatVersion 1 — Epic 2 owns stages; E04 adds the two optional keys.
const stage = z.object({ id: z.uuid(), name: z.string().trim().min(1).max(60) });
export const setupDefinitionSchema = z.strictObject({
  formatVersion: z.literal(1),
  stages: z.array(stage).min(1).max(20),          // order = display order; names unique (case-insensitive)
  // E04: candidateSteps: z.array(...).optional(), formQuestions: z.array(...).optional()
});
export type SetupDefinition = z.infer<typeof setupDefinitionSchema>;
export function defaultSetupDefinition(): SetupDefinition; // Applied, Interview, Committee review,
                                                           // Committee interview, Committee vote, Consistory vote
```

- A stage keeps its `id` across versions when renamed or reordered. Applications point at `stage_id`.
- E04 adds keys without moving existing applications; old versions without the keys read as "no steps, no questions".

### Hiring operations — `src/hiring/*.ts` (take a `Tx`, check no permission)

| Operation | Story | Notes |
|---|---|---|
| `createRoleTx`, `updateRoleTx`, `changeRoleStatusTx(tx, roleId, to, {attachmentCount?})` | S1 | Follows the epic PRD's role status diagram; Filled and Closed need the count |
| `saveStagesTx(tx, roleId, definition)` | S1 | Draft: edits the unlocked version; past Draft: inserts version n+1; refuses removing a stage that holds open applications on the current version (E02-REQ-09) |
| `addCandidateTx(tx, roleId, {name, email?, phone?, source?}, origin)` | S1, S4 | Finds or creates the person (AD-14); refuses a second application in one role (E02-REQ-40); sets current version and first stage |
| `updateApplicantTx(tx, personId, …)` | S1 | Refuses an email that belongs to another person (E02-REQ-52) |
| `appendHistoryTx(tx, entry)` | S1 (S2, S3 use) | The one writer of `application_history` (AD-15) |
| `attachDocumentTx`, `removeDocumentTx` | S2 | Links `document` to `application_document`; removal sets `removed_at` |
| `writeNoteTx`, `editNoteTx(tx, noteId, authorId, body)` | S3 | `editNoteTx` throws `NotPermittedError` when the author differs (AD-20) |
| `setRatingTx`, `moveStageTx`, `setOutcomeTx(declined/withdrew/hired)`, `reopenTx`, `closeOutRoleTx` | S3 | Reason required for each; ended applications refuse moves (E02-REQ-54) |
| `previewImport(rows, stageMap, zipEntries?)` → `{ rows, files: { matched, unmatched, skipped } }` | S4 | Pure, no writes. `matched`: file → row index; `unmatched`: file plus the row indexes it matched (none, or two or more); `skipped`: file plus cause (type or size, E02-REQ-66). `zipEntries` are names and uncompressed sizes from the ZIP's file list (AD-22) |
| `importCandidatesTx(tx, roleId, rows, stageMap)` → created application id per row index | S4 | Reuses `addCandidateTx`, maps the screening sort to a rating and sets `decided_at` (AD-21, AD-22). Signature unchanged; the return value now keys created applications by row index so hand assignments can resolve |
| `importDocuments(actor, created, zip, matched, assignments)` in `src/access/candidates.ts` | S4 | After the import transaction, stores each matched or hand-assigned file through S2's upload path; `.html`/`.htm` go through `htmlToText` first (AD-23). `assignments`: `{ fileName: rowIndex }` for unmatched files the hiring manager placed; unmatched files absent from it are left out and not stored (AD-22) |
| `htmlToText(html: string): string` in `src/core/html-text.ts` | S4 | Pure; no DOM, no headless browser, no platform API (AD-23) |
| `searchCandidatesTx(tx, {q, roleId?})` | S5 | AD-18 |

### Access functions — `src/access/{roles,candidates,documents,notes,search}.ts`

Shape: `(actor: Actor | null, input: unknown) => Promise<ActionResult<T>>`, permission first, then validation, then `withAccess` (story 1.2's `users.ts` pattern).

| Permission | Holders | Actions (audit event, `noun.verb`) |
|---|---|---|
| `role.manage` | HM, admin | `role.created`, `role.updated`, `role.stages_changed`, `role.status_changed` |
| `candidate.view` | HM, admin, interviewer | `role.listed`, `role.viewed`, `application.viewed`, `document.previewed`, `document.downloaded` |
| `candidate.manage` | HM, admin | `application.created`, `applicant.updated` |
| `document.manage` | HM, admin | `document.uploaded`, `document.removed` |
| `note.write_own` | HM, admin, interviewer | `note.created`, `note.updated` (refused when not the author) |
| `rating.set` | HM, admin | `application.rated` |
| `application.move` | HM, admin | `application.stage_changed`, `application.declined`, `application.withdrew`, `application.reopened`, `application.hired` |
| `candidate.import` | HM, admin | `candidate.imported` (one event: created application ids, counts of rows created and skipped, and of files attached, hand-assigned, left out and skipped); each attached file also writes `document.uploaded` |
| `candidate.search` | HM, admin, interviewer | `candidate.searched` (role filter and result application ids; never the query text) |
| — (system) | text sweep | `document.text_extracted` (status only) |

**Audit `details` carry ids, enum values and counts only** — never names, emails, reasons, note text or file names (AD-15).

### File storage adapter (AD-16) — `src/platform/files.ts`

```ts
export interface FileStore {
  put(key: string, body: ReadableStream | ArrayBuffer, meta: { contentType: string; size: number }): Promise<void>;
  get(key: string): Promise<{ body: ReadableStream; size: number; contentType: string } | null>;
  delete(key: string): Promise<void>;   // orphan cleanup now; E06 purge later
}
export function getFileStore(): FileStore; // R2 binding DOCUMENTS on Workers; in-memory in tests
```

Object keys are `documents/<documentId>` — no names or emails in keys.

### File link (AD-16) — `src/access/documents.ts` and `app/files/[token]/route.ts`

- `issueDocumentLink(actor, documentId, disposition: "inline" | "attachment")` checks `candidate.view`, records `document.previewed` or `document.downloaded`, returns `{ url: "/files/<token>", expiresAt }`.
- Token: `base64url({d: documentId, disp, exp, u: userId})` + `.` + HMAC-SHA256 with secret `FILE_LINK_SECRET` (Web Crypto). Lifetime 300 seconds.
- The route verifies the signature and expiry, refuses removed documents, and streams the object with `Content-Type` from the stored media type, `Content-Disposition` from `disp`, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: sandbox`.

### OCR adapter (AD-19) — `src/platform/ocr.ts`

```ts
export interface OcrService {
  /** Reads text from the listed 1-based pages of a PDF. At most 5 pages per call. */
  readPdfPages(pdf: Uint8Array, pages: number[]): Promise<{ page: number; text: string }[]>;
}
export function getOcrService(): OcrService | null; // null when no key is set: scanned pages stay unread
```

## Data schema and migrations

**Core** (`src/core/schema.ts`) — shared with later HR initiatives.

| Table | Columns (all ids UUID v7; times `timestamptz` UTC) | Keys and checks |
|---|---|---|
| `person` (S1) | `id`, `name`, `email` null, `phone` null, `created_at`, `updated_at` | Unique index on `lower(email)` where not null; code stores email trimmed and lowercased |
| `document` (S2) | `id`, `person_id`, `storage_key`, `file_name`, `media_type`, `size_bytes`, `sha256`, `uploaded_by`, `uploaded_at`, `removed_at` null, `removed_by` null | `storage_key` unique; `media_type` in the allowed list from `src/core/document-types.ts` (seven types from S4: adds `.odt`, E02-REQ-20); `size_bytes` ≤ 26,214,400 |
| `document_text` (S5) | `document_id` (PK, FK), `status` (`pending`, `searchable`, `not_searchable`), `method` null (`text`, `ocr`, `mixed`), `body` null, `search` tsvector generated from `body` (`english`), `attempts`, `ocr_pages`, `error_code` null, `updated_at` | GIN on `search` |

**Hiring** (`src/hiring/schema.ts`)

| Table | Columns | Keys and checks |
|---|---|---|
| `role` (S1) | `id`, `title`, `ministerial`, `works_with_minors`, `status` (`draft`, `open`, `on_hold`, `filled`, `closed`), `attachment_count` null, `created_by`, `created_at`, `updated_at` | Check: `attachment_count` not null when status is `filled` or `closed` |
| `role_setup_version` (S1) | `id`, `role_id`, `version`, `definition` jsonb, `locked_at` null, `created_by`, `created_at` | Unique (`role_id`, `version`); only the highest version may be unlocked |
| `application` (S1) | `id`, `role_id`, `person_id`, `setup_version_id`, `stage_id`, `origin` (`added`, `imported`, `applied`), `source` null, `outcome` null (`hired`, `declined`, `withdrew`), `outcome_reason` null, `decided_at` null, `rating` null (`top_candidate`, `strong`, `maybe`, `not_a_fit`), `created_by` null, `created_at`, `updated_at` | Unique (`role_id`, `person_id`); checks: `outcome_reason` and `decided_at` not null exactly when `outcome` is set; index `person_id`; index `decided_at` |
| `application_history` (S1) | `id`, `application_id`, `occurred_at`, `actor_user_id` null, `kind`, `from_value` null, `to_value` null, `reason` null, `subject_id` null (note or document id) | Index (`application_id`, `occurred_at`) |
| `application_document` (S2) | `document_id` (PK), `application_id` | Index `application_id` |
| `note` (S3) | `id`, `application_id`, `author_user_id`, `body`, `created_at`, `updated_at`, `search` tsvector generated (`english`) | GIN on `search`; index `application_id` |

`application_history.kind` is one enum created whole in S1, so S2 and S3 can build in parallel without migration clashes: `added`, `imported`, `applied`, `stage_changed`, `declined`, `withdrew`, `hired`, `reopened`, `rating_changed`, `note_added`, `note_edited`, `document_added`, `document_removed`. (`applied` is E04's.)

```mermaid
erDiagram
  PERSON ||--o{ APPLICATION : "applies as"
  ROLE ||--o{ ROLE_SETUP_VERSION : "versioned setup"
  ROLE ||--o{ APPLICATION : receives
  ROLE_SETUP_VERSION ||--o{ APPLICATION : "uses version"
  APPLICATION ||--o{ APPLICATION_HISTORY : records
  APPLICATION ||--o{ NOTE : has
  APPLICATION ||--o{ APPLICATION_DOCUMENT : links
  APPLICATION_DOCUMENT ||--|| DOCUMENT : "is"
  PERSON ||--o{ DOCUMENT : owns
  DOCUMENT ||--o| DOCUMENT_TEXT : "text for search"
```

**Migration order.** S1: `person`, `role`, `role_setup_version`, `application`, `application_history`. S2: `document`, `application_document`. S3: `note`. S5: `document_text`, both GIN indexes, and a backfill that inserts a `pending` row for each existing document. S4 adds no table (`decided_at` is created in S1); it adds one migration that replaces the `document_media_type_allowed` check (created in `db/migrations/0006_documents.sql`) with the list including `application/vnd.oasis.opendocument.text`. The check is generated from `documentMediaTypes` in `src/core/schema.ts`, so `drizzle-kit generate` after editing `document-types.ts` produces it; the builder confirms the generated SQL drops and re-adds the constraint. Each migration only adds; nothing is renamed or dropped. Rollback before launch is a preview database reset (AD-12 keeps real data out). Whichever of S2 and S3 merges second regenerates its migration number.

**Retention seam (E06).** Everything above is applicant data that E06 purges: `person`, `application`, `application_history`, `note`, `document`, `document_text`, and the R2 objects. Because audit `details` hold only ids (AD-15), the append-only audit log needs no purge. E06 reads each application's decision date from `application.decided_at` (AD-21), never from history.

## Component and state flows

### Upload (S2)

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as Upload route (one file per request)
  participant A as src/access/documents
  participant F as FileStore (R2)
  participant D as Postgres
  B->>R: POST file to /applications/:id/documents
  R->>A: uploadDocument(actor, applicationId, file)
  A->>A: check document.manage (refusal recorded)
  A->>A: check size ≤ 25 MiB, type by extension and first bytes
  A->>F: put documents/<id>
  alt storage refuses
    F-->>A: error
    A-->>B: error, no record (E02-REQ-59)
  else stored
    A->>D: tx: document, application_document, history, audit event
    alt database fails
      A->>F: delete documents/<id> (best effort)
    end
    A-->>B: document listed
  end
```

The browser sends each selected file as its own request, so one refused file never blocks the others (E02-REQ-60). Allowed types and first bytes: PDF `%PDF-`; PNG `89 50 4E 47`; JPEG `FF D8 FF`; Word `.docx` (`PK` zip) and `.doc` (`D0 CF 11 E0`); OpenDocument text `.odt`, media type `application/vnd.oasis.opendocument.text` (`PK` zip, `50 4B 03 04`, the same first-bytes check as `.docx`; the ODF `mimetype` entry is not checked, since not every writer puts it first); plain text `.txt` (valid UTF-8, no NUL bytes). `.odt` is stored and downloadable, not previewable, and not searchable, like `.doc` (E02-REQ-68). Extensions are matched case-insensitively. `.html` and `.htm` are not upload types: they are accepted only inside the import ZIP and stored as text (AD-23).

### Text extraction (S5)

```mermaid
flowchart TD
  S[Document saved] --> P[document_text: pending]
  P --> W[After the response: extract]
  C[Cron sweep every 15 min] --> W
  W --> T{Type}
  T -->|txt| X[Decode UTF-8]
  T -->|docx| M[mammoth raw text]
  T -->|pdf| U[unpdf text per page]
  T -->|doc, odt, jpeg, png| N[not_searchable]
  U --> Q{Pages with < 20 characters?}
  Q -->|none| OK[searchable, method text]
  Q -->|some| O[OCR those pages, first 20 only, 5 per call]
  O --> OK2[searchable, method ocr or mixed]
  X --> OK
  M --> OK
  W -->|error| R{attempts < 3?}
  R -->|yes| P
  R -->|no| N
```

- The upload request starts extraction after it responds (`waitUntil` on Workers). A cron sweep retries `pending` rows older than 5 minutes, at most 5 per run, and picks up the backfill.
- Extracted text is capped at 1 MB per document.
- An OCR failure leaves the text-layer pages searchable; a document with no readable text is `not_searchable` (E02-REQ-45).

### Application states (S3)

```mermaid
stateDiagram-v2
  [*] --> Open: added, imported or applied (first stage)
  Open --> Open: move stage (reason)
  Open --> Declined: decline (reason)
  Open --> Withdrew: withdrawal (reason)
  Open --> Hired: record hire (reason)
  Declined --> Open: reopen (reason)
  Withdrew --> Open: reopen (reason)
  Hired --> [*]
```

"Open" here is `outcome` null. Setting an outcome sets `decided_at` to now (an import sets it from the row, AD-21); reopening clears both. Marking the role Filled or Closed sets every open application to Declined with the one entered reason, in one transaction (E02-REQ-49). Role status changes follow the epic PRD's role status diagram.

## AI and probabilistic boundaries

OCR is the epic's only model-driven part. No LLM, agent or retrieval step is added.

- **Deterministic around it:** the core module decides which pages go to OCR (fewer than 20 characters of text), stores the result, and sets the status. Only the adapter calls the service.
- **Output handling:** the adapter keeps only the text of each page. The app treats OCR text as untrusted data: it is indexed for search and never shown as HTML or run as an instruction.
- **Bounds:** at most 20 OCR pages per document, 5 per call, 3 attempts per document. At ~500 pages a year this stays inside Vision's 1,000 free pages a month; a month above that costs $1.50 per 1,000 pages.
- **Fallback:** no key, a timeout of 30 seconds per call, or an error leaves the text-layer pages searchable; a document with no readable text is `not_searchable` (E02-REQ-45).
- **Release gate:** S5's integration test replays a recorded Vision response for a scanned test PDF; the preview check searches one word from a real scanned test letter (epic Done when).

## Invariants and decisions

### AD-13 — One setup definition per version

- **Binds:** S1, S4, E04
- **Prevents:** E04 adding steps or questions in a second shape, and an edit changing what past applications used (AD-5).
- **Rule:** The hiring module stores each setup version as one `definition` value that `setupDefinitionSchema` validates.
- **Rule:** The hiring module locks version 1 when the role leaves Draft. A change after that inserts the next version.
- **Rule:** A stage keeps its id across versions. Each application stores its `setup_version_id` and `stage_id`.
- **Rule:** The profile and the candidate list show each application's stage by its name in the role's current version, matched by `stage_id` (E02-UX-19).
- **Rule:** IF the stage is not in the current version, THEN the hiring module shows the name from the application's own version with a version tag, for example "Committee interview v1".
- **Rule:** The Move menu lists only the stages of the application's own version (E02-UX-65).
- **Note:** amended 2026-12-14. The hiring manager chose the newest stage name over the own-version name (story 2.1, commit 19d6078); the E02-UX-19a fallback is not built.
- **Why:** a JSON definition lets E04 add keys without a migration of applications; at this load the lack of a foreign key on `stage_id` costs nothing.

### AD-14 — An applicant is a Core person

- **Binds:** S1, S4, E04, later HR initiatives
- **Prevents:** two people records for one email address, and a copy of the applicant at onboarding.
- **Rule:** The core module stores each applicant as one `person`. The hiring module matches people by lowercased email address.
- **Rule:** An application stores `origin` (added, imported or applied) and an optional free-text `source`.

### AD-15 — History is a hiring record; audit details hold no applicant content

- **Binds:** S1–S5, E03–E06
- **Prevents:** reasons and note text in the permanent audit log, which E06 could never purge (INV-6, AD-8).
- **Rule:** The hiring module writes each profile history entry to `application_history` in the same transaction as the change.
- **Rule:** Audit event `details` hold only ids, enum values and counts.
- **Why:** the audit log is append-only by database trigger (story 1.2).

### AD-16 — Files through one adapter, served by a 5-minute app link

- **Binds:** S2, S5, E03, E04
- **Prevents:** a bucket address in a page or response, and code that works only with R2 (AD-6, AD-11).
- **Rule:** Code reaches files only through `src/platform/files.ts`.
- **Rule:** The app issues a signed link to `/files/<token>` only after the AD-4 check. The link expires after 300 seconds.
- **Rule:** The upload route accepts one file per request, at most 26,214,400 bytes, and checks the type by extension and first bytes.
- **Why:** R2 presigned URLs carry the bucket host, which story 2.2's high-risk check forbids.

### AD-17 — Text extraction runs after save, in the app

- **Binds:** S5
- **Prevents:** an upload that fails or waits because extraction or OCR is slow.
- **Rule:** The core module extracts text after the document is saved, with unpdf for PDF text and mammoth for `.docx`.
- **Rule:** The core module sends only PDF pages with fewer than 20 characters of text to the OCR adapter, at most 20 pages per document.
- **Rule:** The extraction job acts as the `system` actor in the audit log.

### AD-18 — Search with Postgres full text

- **Binds:** S5
- **Prevents:** a second search service, and removed documents in results.
- **Rule:** The hiring module matches name and email with `ILIKE`, and note and document text with `websearch_to_tsquery('english', q)`.
- **Rule:** The search returns at most 50 applications and excludes removed documents.
- **Why:** a few hundred applications fit one Postgres query with no extra service.

### AD-19 — Google Cloud Vision reads scanned PDF pages (E02-OQ-6)

- **Binds:** S5
- **Prevents:** an OCR service that keeps or trains on applicant data, or one that ties the app to Cloudflare (INV-10, AD-11).
- **Rule:** The OCR adapter calls Google Cloud Vision `files:annotate` with `DOCUMENT_TEXT_DETECTION`, sending the PDF bytes inline over HTTPS, 5 pages per call.
- **Rule:** The adapter reads the API key from the secret `GOOGLE_VISION_API_KEY`; on Google Cloud it uses the service account instead.
- **Why:** see the comparison below. The hiring manager chose Vision on 2026-12-14.

| Option | Works from a Worker | Cost at ~500 pages a year | Keeps or trains on data | Portable |
|---|---|---|---|---|
| **Google Cloud Vision (chosen)** | Synchronous, PDF bytes inline, 5 pages per call | $0: first 1,000 units a month free; each PDF page is one unit ([pricing](https://cloud.google.com/vision/pricing)) | Synchronous calls "processed in memory and not persisted to disk"; content not used except to provide the service ([data usage](https://cloud.google.com/vision/docs/data-usage)) | Native to the planned Google Cloud move |
| Google Document AI OCR | Synchronous, 15 pages per call | $0: first 1,000 pages a month free ([pricing](https://cloud.google.com/document-ai/pricing)) | Online requests in memory; "never use customer data to improve our models" ([security](https://docs.cloud.google.com/document-ai/docs/security)) | Native; needs a processor set up first. Fallback |
| Cloudflare Workers AI `toMarkdown` | Yes | Free allocation | No retention, no training ([data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/)) | Cloudflare only. Reads the PDF text layer and describes images; it does not OCR scanned pages ([how it works](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/how-it-works/)) |
| Azure Document Intelligence Read | Asynchronous (poll) | $0 on the free tier, 500 pages a month ([pricing](https://azure.microsoft.com/pricing/details/document-intelligence/)) | Input and results kept up to 24 hours ([data privacy](https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/document-intelligence/data-privacy-security)) | Adds a third cloud |
| AWS Textract | Synchronous PDF is 1 page only ([limits](https://docs.aws.amazon.com/textract/latest/dg/limits-document.html)) | About $0.75 a year after a 3-month free tier ([pricing](https://aws.amazon.com/textract/pricing/)) | Used for service improvement unless an organization opt-out policy is set ([opt-out](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_ai-opt-out.html)) | Adds a third cloud |
| Mistral OCR | Synchronous, inline PDF | About $2 a year at $4 per 1,000 pages ([pricing](https://mistral.ai/pricing/api/)) | OCR outside training, zero retention by default ([help](https://help.mistral.ai/en/articles/156194-does-mistral-ai-exploit-users-data-to-train-its-models)) | Adds a vendor |

Checked 2026-12-14. The Vision pricing page was read directly; the other pages were read through search excerpts of the official URLs, and S5 re-reads them before the key is created (Open questions).

**Data handling.** Only scanned PDF pages leave the app, over TLS, to a service that does not store synchronous inputs or train on them. Images, Word and text files never leave. The OCR service joins the launch check (AD-12) before real applicants.

### AD-20 — Domain refusals are recorded by the access layer

- **Binds:** S3 (note ownership), later epics
- **Prevents:** an interviewer's attempt to edit another's note going unrecorded (E02-REQ-24, E02-REQ-43, INV-9).
- **Rule:** A domain operation throws `NotPermittedError` from `src/core` when a record-level rule refuses the actor.
- **Rule:** The data access layer records a `refused` event for that error and returns the `forbidden` result.
- **Why:** domain modules never import `src/access`; story 1.2's layer checks only app-role permissions today.

### AD-21 — An application stores its decision date

- **Binds:** S3, S4, E06
- **Prevents:** retention counting an imported decision from the import day, and E06 reading dates out of history entries (INV-6, E02-REQ-65).
- **Rule:** The hiring module sets `application.decided_at` in the same change that sets `outcome`, and clears both on reopen.
- **Rule:** An in-app outcome takes the current time. An imported outcome takes the row's decision date, or the import time when the row has none.
- **Rule:** History entries keep the time the change was recorded in the app. The import writes no backdated history entry.
- **Why:** E06 needs one indexed date per application; history stays an honest record of what happened in the app.

### AD-22 — Import maps sorts to ratings and matches ZIP files by name

- **Binds:** S4
- **Prevents:** a file attaching to the wrong candidate, a file silently dropped because its name was ambiguous, and a ZIP import that bypasses S2's type, size and storage rules.
- **Rule:** The import sets the rating from the screening sort: Advance to `strong`, Maybe to `maybe`, Pass to `not_a_fit`. A row with no sort stays unrated (E02-REQ-62).
- **Rule:** The source is a ZIP the hiring manager downloads from the shared Drive folder; Drive converts Google Docs to `.docx` in it. Reading Drive directly (Google sign-in) is Later (hiring manager, 2026-12-14).
- **Rule:** The import reads each file by its base name (the last path segment), so files inside the ZIP's top folder match like files at its root. It ignores folder entries, `__MACOSX/` and names starting with `.`.
- **Rule:** Normalizing applies NFKC, lowercases, and turns runs of spaces, `_`, `-`, `.` and `,` into one space, then trims. "Perri-Buechner, Victoria - Resume" becomes `perri buechner victoria resume`.
- **Rule:** A candidate's name forms are its normalized "first last" and every "last first" rotation of its tokens (for `mary ann smith`: `ann smith mary` and `smith mary ann`), so a multi-word name matches "Last, First" whichever token starts the surname.
- **Rule:** A file matches a candidate when its normalized base name (extension removed) begins with one of that candidate's name forms, followed by a space or the end (E02-REQ-63). The candidates are the rows this import will create.
- **Rule:** A file that matches no candidate, or two or more, is not skipped. The preview returns it as unmatched, with the row indexes it matched, and the hiring manager assigns it to one candidate by hand or leaves it out (E02-REQ-64, E02-REQ-69). A different surname between the résumé and the Indeed page (`victoria-buechner-original-application.HTML` against "Victoria Perri-Buechner") lands here.
- **Rule:** The confirm request carries the hand assignments as `{ fileName: rowIndex }`. The server re-runs the preview, refuses the confirm with a validation error (nothing written) when an assignment names a file its preview does not list as unmatched or a row that is not an application this import creates, and otherwise attaches each assigned file to that application.
- **Rule:** Unmatched files the hiring manager leaves out are not stored; the audit event counts them as left out.
- **Rule:** The import skips a file, with its cause, only when it fails S2's type or size check, or AD-23's empty-text check (E02-REQ-66).
- **Rule:** Only applications this import creates receive files; rows skipped as duplicates receive none.
- **Rule:** The import accepts one ZIP of at most 100 MB (Cloudflare's request body limit on the Free and Pro plans, from memory; S4 checks it) and 200 files. The real Drive folder holds 64 files (33 Indeed `.HTML` pages, 17 PDFs, 9 `.docx` including 2 converted Google Docs, 3 `.odt`, 1 `.txt`, 1 `.jpg`), well inside both limits.
- **Rule:** The preview reads only the ZIP's file list. At confirm, the browser sends the CSV, the ZIP and the assignments again, and the server checks all three again.
- **Rule:** The server creates the applications in one transaction, then stores and attaches each file as its own step. A failed file is listed as skipped and leaves the applications in place.
- **Note:** revised 2026-12-14 (hiring manager): either-order matching and hand assignment replace "ambiguous: skipped".

### AD-23 — Indeed HTML pages are saved as their visible text (E02-OQ-8)

- **Binds:** S4, S5
- **Prevents:** a headless browser or a Cloudflare-only API in the import (AD-11), and HTML (with its scripts) served back from the app.
- **Rule:** The import accepts `.html` and `.htm`, matched case-insensitively (`.HTML` included), only inside the import ZIP. Ordinary upload still refuses them; they are not added to `src/core/document-types.ts`'s upload list.
- **Rule:** The HTML source must pass the 25 MB limit (`MAX_DOCUMENT_BYTES`), checked on the ZIP entry's size at preview and on the bytes at confirm.
- **Rule:** At confirm, the server converts each HTML file with `htmlToText` in `src/core/html-text.ts`: a pure function with no DOM, no headless browser and no platform API. It decodes the bytes as UTF-8 (invalid bytes become U+FFFD), drops `<script>`, `<style>`, `<head>`, `<noscript>` and `<template>` elements with their content, drops comments and all remaining tags, turns block-level tags (`p`, `div`, `br`, `li`, `tr`, `h1`–`h6`) into line breaks, decodes named and numeric entities, collapses runs of spaces within a line, and keeps at most one blank line between lines.
- **Rule:** The import stores the result as `text/plain`, named `<base name> (Indeed application).txt` (`victoria-buechner-original-application (Indeed application).txt`), through S2's upload path and checks, so it gets the same storage, history, audit event and size check. When the name would pass 255 characters, the base name is shortened.
- **Rule:** A file whose visible text is empty is skipped with that cause (E02-REQ-66).
- **Rule:** S5 makes the text searchable like any `.txt` (E02-REQ-67).
- **Why:** the hiring manager wants the Indeed pages in the profile and searchable; plain text keeps the application's words, needs no conversion service, and runs the same on Google Cloud. No PDF conversion and no Browser Rendering (hiring manager, 2026-12-14).

**OKR and invariant check.** OKR-3: documents live in the profile, counted per application, and the count is entered at close — no decision adds friction to uploading. INV-1: files and text open only through AD-4 and AD-16; imported HTML is stored as text, never served as HTML (AD-23). INV-6: removed documents and their text stay until E06; each application carries its decision date for E06, imported ones from the original decision (AD-21); history lives outside the audit log so it can be purged later. INV-9: every access function and the system job write audit events; refusals included (AD-20). INV-10: TLS to R2, Neon and Vision; R2 and Neon encrypt at rest [ASSUMPTION: confirmed for both at the launch check, AD-12]; Vision keeps no input.

## Stack

| Name | Version | Use |
|---|---|---|
| unpdf | 3.1.0 (npm, 2026-12-12) | PDF text per page, runs on Workers (S5) |
| mammoth | 1.13.1 (npm, 2026-12-05) | `.docx` raw text (S5) |
| Google Cloud Vision API | v1 `files:annotate` | OCR for scanned PDF pages (S5) |
| Cloudflare R2 | managed | Private bucket, binding `DOCUMENTS` (S2) |
| fflate | 0.8.4 (npm, 2026-12-07) | Reads the import ZIP one file at a time (S4) |

[ASSUMPTION: S5 confirms in its first test that unpdf and mammoth run inside the Worker bundle; the builder may pin unpdf 3.0.0 if 3.1.0 is too new to trust.]

**Workers plan.** Extracting text from a 25 MB PDF needs more CPU time than the Workers Free plan's 10 ms per request; Workers Paid ($5 a month) allows 30 seconds by default. The hiring manager approved moving the preview to Workers Paid before S5 is built (2026-12-14).

## Spine impact and deferred

**Spine changes** (approved by the hiring manager and applied 2026-12-14):

1. **AD-4:** add the rule "Audit event details hold only ids, enum values and counts" (from AD-15), since E03–E06 all write audit events.
2. **AD-11 and Stack:** name the OCR adapter `src/platform/ocr.ts` with Google Cloud Vision; add unpdf and mammoth; note Workers Paid from S5.
3. **Core entities diagram:** `ROLE_DEFINITION` becomes `ROLE_SETUP_VERSION` (the PRD's word); `DOCUMENT` belongs to `PERSON` and links to an application through `APPLICATION_DOCUMENT`.
4. **Contract index:** "Role definition format" → Designed, `src/hiring/setup-definition.ts`; add "File storage adapter and file link" (E02, `src/platform/files.ts`) and "OCR adapter" (E02, `src/platform/ocr.ts`).
5. **Operations, Cost:** Workers Paid ($5 a month) from S5, not only at launch; Vision $0 at this volume.

**Story-ticket changes for Sofia** (stories 2.1–2.3 and 2.5):

- **2.1:** the "Added / Imported / Applied" value is the application's **origin**; **source** is the free-text field (Referral). S1 also creates the full `application_history` kind list (AD-15) and adds `src/hiring/**` to the lint rule.
- **2.1:** stage removal is refused only while **open** applications on the current version sit in the stage; ended applications do not block (hiring manager, 2026-12-14).
- **2.2:** "Word" means `.docx` and `.doc`; `.doc` files upload and download but are not searchable (AD-17; hiring manager, 2026-12-14). Add `FILE_LINK_SECRET` to the person step.
- **2.4:** correct its Assumption: the import does not backdate the outcome's history entry. It sets `application.decided_at` from the row's decision date, and E06 reads that column (AD-21). ZIP matching, limits and the rating map follow AD-22; files attach only to applications this import creates. Story 2.4 also waits on S2 (file storage).
- **2.4 (2026-12-14 decisions):** story 2.4 now also builds: (1) `.odt` as a document type everywhere — `application/vnd.oasis.opendocument.text` with the `PK` first-bytes check in `src/core/document-types.ts` (`documentMediaTypes`, `BY_EXTENSION`, `MAGIC`, `KIND_LABEL`), `DOCUMENT_ACCEPT` and the hint and type-refusal text (wording per E02-UX-40), not previewable, `not_searchable` in S5; plus the migration replacing the `document_media_type_allowed` check from `0006_documents.sql` (E02-REQ-20, E02-REQ-68). This changes 2.2's rules. (2) Indeed HTML to text with `htmlToText` (AD-23, E02-REQ-67). (3) Either-order name matching (AD-22, E02-REQ-63). (4) Hand assignment: unmatched files in the preview, an assign-or-leave-out choice per file, `assignments` in the confirm request re-checked on the server (AD-22, E02-REQ-64, E02-REQ-69); type and size failures skipped with cause (E02-REQ-66). Source is a ZIP downloaded from the Drive folder; reading Drive directly is Later.
- **2.3:** the history reads `application_history`, not audit events (replaces its Assumption); declining, withdrawing, hiring and reopening set or clear `decided_at` (AD-21); note ownership refusal uses AD-20, which needs a small addition to story 1.2's layer.
- **2.5:** the "Stored encrypted" verification row means platform encryption at rest confirmed at the launch check, not app-level encryption, which would break Postgres search (hiring manager agreed 2026-12-14). Person step: a Google Cloud project with the Vision API on and an API key restricted to it, plus Workers Paid. Remove the E02-OQ-6 Unknown.

**Deferred to `bmad-build`:** page layouts and component split, Zod field messages, the import file parser (the published import columns are in the epic PRD), the exact SQL of the search query, the cron schedule string, and file names inside each module.

## Open questions

- **Vision endpoint status:** Google's v1 `files:annotate` reference sits under a `/deprecation/` path; this session could not open that page. S5's builder checks it before creating the key; if deprecated, the adapter calls Document AI OCR instead (same terms, same free tier). Owner: S5 builder.
- **ZIP request size on the deployed plan:** the 100 MB ZIP limit rests on Cloudflare's request body limit, from memory (AD-22). S4's builder confirms it for the plan in use (Workers Paid from S5) before setting the limit; the real 64-file folder is expected to be far smaller. Owner: S4 builder.

**Closed:** E02-OQ-8 (Indeed HTML exports) — the hiring manager chose on 2026-12-14 to save each page as plain text of its visible text; see AD-23.
