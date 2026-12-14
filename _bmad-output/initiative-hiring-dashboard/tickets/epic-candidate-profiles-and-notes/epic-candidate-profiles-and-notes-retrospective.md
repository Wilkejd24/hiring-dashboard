---
epic: epic-candidate-profiles-and-notes
date: 2026-12-14
verdict: accepted-with-open-items
criteria: declared
headless: false
---

# Retrospective — Epic 2: Candidate profiles and notes

## Epic summary

- **Epic:** [epic-candidate-profiles-and-notes.md](epic-candidate-profiles-and-notes.md). It has 69 requirements (E02-REQ-01 to 69), 4 binding invariants (INV-1, 6, 9, 10), one OKR (OKR-3) and a `Done when` list. The criteria are **declared**.
- **Tickets, in build order:**

| Ref | Story | status / state | Plan | Delivered in |
| --- | --- | --- | --- | --- |
| 2.1 | [Open a role and add candidates](tickets/story-open-a-role-and-add-candidates.md) | done / done | [plan](tickets/story-open-a-role-and-add-candidates-plan.md) | PR #6 (`d7974df`); migration record PR #7 |
| 2.2 | [Every document in the profile](tickets/story-every-document-in-the-profile.md) | done / done | [plan](tickets/story-every-document-in-the-profile-plan.md) | PR #11 (`c19e5c3`); Safari fix PR #13 (`6861dce`); migration record PR #12 |
| 2.3 | [Notes, ratings, stages and history](tickets/story-notes-ratings-stages-and-history.md) | done / done | [plan](tickets/story-notes-ratings-stages-and-history-plan.md) | PR #9 (`ec14df9`); migration record PR #10 |
| 2.4 | [Bring in hires under way](tickets/story-bring-in-hires-under-way.md) | done / done | [plan](tickets/story-bring-in-hires-under-way-plan.md) | Decisions PR #15; build PR #18 (`2b9c6ea`); records PRs #19, #21 |
| 2.5 | [Find a candidate](tickets/story-find-a-candidate.md) | done / done | [plan](tickets/story-find-a-candidate-plan.md) | PR #20 (`5fe97f9`); records PR #21 |
| 2.6 | [Readable type in the staff app](tickets/story-readable-type-in-the-staff-app.md) | done / done | [plan](tickets/story-readable-type-in-the-staff-app-plan.md) | PR #16 (`e95c1fd`); record PR #17 |

- **Tickets still at `built`:** none. **Unfinished tickets (`pending_tickets`):** none.
- **Commit ranges.** The builds ran on parallel branches (2.2 with 2.3, 2.4 with 2.5, 2.6 between them), and 2.2 and 2.3 share a baseline (`d433b28`). The baselines are not in one line, so each story's range is recovered from its PR merge on main as `<merge>^1..<merge>`. Merges of main into a story branch drop out of these ranges, so each range holds only that story's own commits.

| Story | Range | Commits | Merges (measured) | Files (code) | Lines added (code) |
| --- | --- | --- | --- | --- | --- |
| 2.1 | `d7974df^1..d7974df` | 7 | 2 (1) | 40 | 4,740 |
| 2.3 | `ec14df9^1..ec14df9` | 9 | 1 (1) | 33 | 2,751 |
| 2.2 | `c19e5c3^1..c19e5c3` | 10 | 2 (1) | 36 | 2,628 |
| 2.2 fix | `6861dce^1..6861dce` | 2 | 1 (1) | 4 | 24 |
| 2.6 | `e95c1fd^1..e95c1fd` | 10 | 3 (1) | 28 | 373 |
| 2.4 | `2b9c6ea^1..2b9c6ea` | 11 | 1 (1) | 28 | 3,762 |
| 2.5 | `5fe97f9^1..5fe97f9` | 14 | 2 (1) | 51 | 2,828 |

  "Code" leaves out `_bmad*`, the lockfile and migration snapshots. Each range has merges from main that were not measured. They bring in other stories' work, which is counted in that story's own row.
- **`tickets.py trace`:** every E02 requirement is covered. There are no dangling covers or invariants and no covers drift. OKR-3 maps to E02-REQ-41 (2.1), and 2.1 and 2.2 claim it. One context gap: 2.1's plan does not list the epic PRD in its context. Story 2.6 covers no E02 ID. Its own REQ-01 to 10 are not epic requirements, so trace cannot see them (F-S1).
- **Evidence inventory:**
  - **Read:** the epic file, the six story files and the six plans. For the plans that means the Implementation Notes, Review Triage Logs, Design Notes, Verification and Plan Change Logs. Also read: `tickets.py status`, `find` and `trace`, `git_evidence.py` for every range above, `_bmad-output/deferred-work.md`, PR #13's description, the CI run list, `db/migrations/`, `wrangler.jsonc` and `.github/workflows/deploy-preview.yml`.
  - **Code review:** a single seam reviewer applied the adversarial, edge-case and verification-gap lenses to the boundaries between stories, over `7a6268e..39f8a74`. The full multi-reviewer `bmad-review` was **not** run, so the review is **narrowed** to cross-story seams. Each story's in-story review is in its plan. Before routing, I re-checked every finding against the code.
  - **Re-run in this retro:** typecheck, lint, `npm test` and `npm run e2e` (see Behavior verification).
  - **Companions:** I opened the architecture spine (AD-12, AD-19), the arch-epic (launch-check and encryption lines) and the initiative file (open questions). I did not need the epic PRD, EXPERIENCE.md or DESIGN.md for any finding.
  - **Run folders in the epic folder:** none.
  - **Previous retrospective:** [Epic 1's](../epic-accounts-and-permissions/epic-accounts-and-permissions-retrospective.md). The follow-through is below.
  - **Session logs:** not available to this run. Process findings come from the plans, the commits, the PRs and BMad HQ's brief. I checked every item in the brief against those sources. One item (F-P2's deploy timing) has no written source and is marked **reported by BMad HQ**.
  - **Real applicant files:** story 2.4's real CSV and Drive ZIP were checked in BMad HQ only. No binary or data file was ever added under `tests/fixtures/` in this epic. `tests/fixtures/drive-folder.ts` builds a synthetic copy and says so.

## Findings

Each finding gets two dispositions: what to do about this instance (**fix now**, **defer** or **accept**) and what would prevent the next one.

Provenance: **Seam** is the cross-story reviewer, and every claim was re-checked by this run. **Retro** is this run's own reading.

### Spec-to-implementation reconciliation

| # | Finding | Source | Disposition | Prevention |
| --- | --- | --- | --- | --- |
| F-S1 | **Story 2.6 is outside the epic's spec.** It was added mid-epic from the hiring manager's feedback in Safari (option A, sans only), with Sally writing DESIGN.md "App typography". The epic file's Story Coverage Matrix still lists S1 to S5, and its Notes don't record the decision. The story's REQ-01 to 10 are not E02 IDs, so `trace` cannot cover them. | 2.6 story Notes; `8e96a17`; epic file Story Coverage Matrix; `tickets.py trace` (2.6 covers `[]`) | **Fix now** (spec reconciliation): action A7. | When a story joins an epic mid-way, Sofia adds it to the coverage matrix and Notes in the same change. |
| F-S2 | **Story 2.4's design changed after refinement, once the real Drive folder was inspected.** Changes: Indeed HTML saved as text (E02-REQ-67), .odt accepted (E02-REQ-68), names matched in either order, and files that match no one or several candidates assigned by hand (E02-REQ-63, 64, 69). The epic and arch-epic were updated before the build (PR #15, AD-22, AD-23), so the as-built matches the spec. | Epic Notes (Drive folder decisions); PR #15; 2.4 plan Design Notes "Real file shapes" | **Accept.** Recorded as a win: the spec caught up before the code. | For any story that reads files from outside the app, check the real files before refinement, not after. |
| F-S3 | **Story 2.5 sent the whole PDF to Vision, which contradicts AD-19 ("Only scanned PDF pages leave the app").** The review caught it as an intent gap. The hiring manager chose option B: a temporary PDF of only the scanned pages (pdf-lib 1.17.1), with a 7.5 MB limit. | 2.5 plan Review Triage Log #3; `e97633e`; `f7bd1da` | **Accept** (fixed before merge). | The frozen rule had two readings. Write data-handling rules as testable statements ("the request body holds only scanned pages"). |
| F-S4 | **Accepted deviations**, recorded so later retros stop re-flagging them: migration numbers skip 0004, because 2.3's file was renamed to 0005 and 2.2's became 0006. Drizzle keys on the journal, so the gap is harmless. 2.2's plan Verification still says "migration 0004", which means 0006. In 2.1's plan, "Neon migrated" is written twice. | `db/migrations/`; `_journal.json`; plans 2.2, 2.3 and 2.1 Implementation Notes | **Accept** | — |

### Diff-scope review (seams between stories)

| # | Finding | Source | Disposition | Prevention |
| --- | --- | --- | --- | --- |
| F-R1 | **A failed import response after the save leads to a retry that duplicates rows and drops files.** `confirmImport` commits every application first, then stores files one at a time in the same request, from a ZIP of up to 50 MB with up to 200 files. If the Worker runs out of memory or CPU, or the connection drops in that phase, the wizard shows "Couldn't reach the server" and stays on Confirm. Pressing Confirm again skips rows that have an email, because 2.1's duplicate rule now applies to them, so their ZIP files never attach. Rows with no email are created twice. Nothing shows that the first save went through. | `src/access/import.ts` (commit, then "After the commit: each file alone"); `app/imports/[roleId]/route.ts`; `import-wizard.tsx`; Seam (medium, plausible) | **Fix** before the next import: action A3. The real imports for both searches already ran on the preview and passed (2.4 preview check). | When a request writes in two phases, the story's edge-case matrix covers a failure between the phases. |
| F-R2 | **The text sweep is too slow for import volume.** `SWEEP_BATCH = 5` with a 15-minute cron, against `MAX_ZIP_FILES = 200`. The import extracts its files one after another in one after-response task, which Cloudflare cuts off about 30 seconds after the response. So most files wait for the sweep, and a 200-file import takes about 10 hours to become fully searchable. 2.5 sized the sweep for upload retries, but 2.4 produces files in bulk. | `src/hiring/document-text.ts:22`; `src/core/import-format.ts:353`; `wrangler.jsonc:35`; 2.5 plan Review Triage Log #5; Seam (medium, confirmed) | **Fix** with A3. | When a story adds a background job, size it against every producer, including those in sibling stories. |
| F-R3 | **Production has no cron.** `triggers.crons` is set only under `env.preview`. On the first production deploy, the 0008 backfill rows and any unfinished extraction would stay `pending` for good. | `wrangler.jsonc:35`; Seam (low, confirmed) | **Defer** to the launch check: action A2. | — |
| F-R4 | **Some interviewer refusals are not recorded.** The import and upload routes return 4xx for transport problems before the permission check runs: a missing length, an oversize body, a bad form, or the wrong file count. An interviewer posting an oversize ZIP gets 413 and no `refused` event. Requests that pass these checks are refused and recorded as required. | `app/imports/[roleId]/route.ts` (lines 52-71); `app/applications/[applicationId]/documents/route.ts` (lines 45-62); Seam (low, confirmed) | **Fix** with A3 (cheap). | Put the permission check first in every route handler, as server actions already do. |
| F-R5 | **A file link works for up to 5 minutes after its user is deactivated.** `openDocumentLink` checks the signature, the expiry and whether the document was removed, but not whether the link's user is still active. The access was recorded when the link was issued (AD-16), so the effect is small. | `src/access/documents.ts` (`openDocumentLink`); Seam (low, confirmed) | **Accept**, as AD-16's design. Revisit if links get longer lifetimes. | — |
| F-R6 | **Some cross-story behaviour is tested on one side only.** No test runs the import's own extraction step (`setAfterResponseForTests` is never used in `import.test.ts`). No import test checks that imported files get a `document_added` history entry (E02-REQ-32). No search test finds an imported document or an Indeed page converted to text. | `tests/integration/import.test.ts`; `tests/integration/text-extraction.test.ts`; Seam (low, confirmed) | **Fix** with A3. | Story ACs that reuse another story's path ("goes through the upload path") need a test on the reusing side. |

**Seams checked and clean** (each re-checked against the code):
- The system actor cannot be used from a user path. `withAccess` and `assertAccess` refuse it and record the refusal, and the sweep needs its own signed job token. Story 1.3's in-transaction re-check is intact.
- Imported files go through 2.2's `uploadDocument`, with the same type and size check, history entry, audit event and object clean-up.
- .odt is consistent everywhere: download only, sandboxed, never extracted, and shown as "Not searchable".
- Removed documents and their text are excluded from search ranking and snippets.
- Uploads and imports both write profile history.
- Import applies same-person linking and duplicate refusal under the role lock, and uses the current setup version.
- Close-out, reopen and import all lock the role row.
- The inline PDF without the sandbox (PR #13) can only be a file that starts with `%PDF-`. Imported HTML is stored as `text/plain` and keeps the sandbox.
- No 2.4 or 2.5 action is open to an interviewer except search, which is allowed by design.
- No `dangerouslySetInnerHTML` is used in search results.

### Aggregate views

| View | Result | Source / scope |
| --- | --- | --- |
| Architecture delta | Layers still point down: pages → `src/access` → `src/hiring`/`src/identity` → `src/core` → `src/platform`. 2.1 added `src/hiring` to the lint rule. 2.3 moved `appendHistoryTx` to `src/hiring/history.ts` to avoid a roles ↔ candidates cycle. 2.5 widened `Actor` to `UserActor \| SystemActor`, which touched 10 call sites, and the gate still refuses the system actor. Lint is clean. **Accept.** | Plans 2.1, 2.3 and 2.5 Implementation Notes; `npm run lint`. **Narrowed:** no dependency-graph tool was run. |
| Duplication map | No duplicated logic across stories. 2.4 reuses 2.2's `uploadDocument` and 2.1's `addCandidateTx`. 2.5 reuses 2.4's `NotSearchableBadge`. 2.1 moved `fieldErrors` and `isUniqueViolation` to `src/core/errors.ts` for reuse. | Seam review; plan notes |
| God-class / size growth | `app/(staff)/roles/[roleId]/import/import-wizard.tsx` is 861 lines and is the only candidate. It is one client component holding a three-step wizard. The other largest files: `src/hiring/candidates.ts` 494, `src/core/import-format.ts` 419, `documents-card.tsx` 406, `src/hiring/roles.ts` 399. **Defer:** split the wizard by step when it next changes (A3 is the likely moment). | `wc -l`; `git_evidence.py` (2.4: +868 on the wizard) |
| Pattern divergence | None that matters. All stories use `withAccess`, `ActionResult`, Zod, `noun.verb` audit events, and details holding ids and counts only. The route handlers in 2.2 and 2.4 check transport before permission (F-R4), unlike the server actions. | Diff; F-R4 |

### Process (from plans, commits, PRs and BMad HQ's brief)

| # | Finding | Source | Disposition | Prevention |
| --- | --- | --- | --- | --- |
| F-P1 | **Migrations were run by hand, in three different ways, and one was applied twice.** <br>0003, 0005 and 0006 went over Neon's HTTPS SQL endpoint from the session the hiring manager started for 2.1. The 2.3 and 2.4 builder sessions' permission checks refused to fetch the Neon credentials. <br>0007 and 0008 were applied by hand in the Neon SQL Editor, with BMad HQ guiding. 0007 was run twice. The second run re-created the identical check and added a duplicate `__drizzle_migrations` row (id 8), found at 0008's before-check and deleted. 0008 then went in as id 9. <br>0003, 0005, 0006 and 0007 were applied **after** their merge had deployed, so for a few minutes the preview ran code ahead of its schema. 0008 was applied before the merge on purpose, because it only adds. | Plans 2.1, 2.2, 2.3, 2.4 and 2.5 Implementation Notes; `df771c4`, `f36ff06`, `27a5656`; CI run times | **Fix now:** action A1 (hiring-manager decision, Q1). | A before-check and an after-check against `__drizzle_migrations` caught the double apply. Make that check standard, and apply add-only migrations before merge. |
| F-P2 | **The Safari PDF bug was found by the hiring manager's preview check, not by the tests.** `Content-Security-Policy: sandbox` on inline PDFs stops Safari's PDF viewer. Chromium renders the PDF anyway, which is why e2e passed. PR #13 dropped the sandbox for inline PDFs only. The fix at first looked like it had failed, only because the deploy had not finished (**reported by BMad HQ**; the merge's deploy ran 17:59-18:02 UTC). | 2.2 plan Implementation Notes "preview check"; PR #13 description; CI run for `6861dce` | **Accept**. The fix is in and tested. | The e2e suite runs only Chromium, so keep the Safari preview check for any viewer or file change. Before a re-test, confirm the deploy run has finished. |
| F-P3 | **Parallel builds cost renumbering and merges.** 2.2 and 2.3, then 2.4 and 2.5, both generated the next migration number. 2.3's 0004 became 0005, 2.2's became 0006 after merging 2.3, and 2.5's became 0008 after merging 2.4. Each later branch merged main and re-checked `drizzle-kit generate` for drift. 2.5's review had to diff against `origin/main` because its baseline diff included 2.4's code. | Plans 2.2, 2.3 and 2.5 Implementation Notes; `1437a49` and other main merges | **Accept**. It worked, and drift checks were clean each time. | When two stories in parallel both add a migration, name the order in the plans up front (the second one merges main first). |
| F-P4 | **Preview-check records are uneven.** All six plans now hold a dated record by the hiring manager (closes Epic 1's A13). 2.1, 2.2, 2.4 and 2.5 list what was checked. 2.3 and 2.6 say only "all of the plan's checks … all passed". | Plans' Implementation Notes | **Accept**. The plans' Verification sections name the checks. | Keep listing the checks in the record itself. |
| F-P5 | **Wins the evidence confirms.** <br>- Every story had a review pass that found real defects: 2.1 5 patches, 2.2 7, 2.3 1 (a reopen and close-out race), 2.4 6, 2.5 2 plus the AD-19 intent gap, 2.6 5. <br>- The hiring manager's decisions were recorded in the plans as they were made. <br>- Real applicant files stayed out of the repo. <br>- The e2e browser-revision workaround was documented once and reused. | Plans' Review Triage Logs | — | Keep the per-story review and the decision records. |

## Behavior verification

This retro re-ran the checks on `claude/epic-2-retro` (same code as main `39f8a74`), against local Postgres 16:
- `npm run typecheck` and `npm run lint`: clean.
- `npm test`: **348 passed** (348).
- `npm run e2e -- --trace off`: **14 passed** (14). It used the installed Chromium 1243 through a scratch `PLAYWRIGHT_BROWSERS_PATH` symlink folder.

The deployed preview was **not exercised by this run**. Deployed evidence is the hiring manager's preview check for each story, recorded in each plan. This includes the first live Google Vision call (2.5) and the import of the real Assist AI CSVs and Drive ZIPs (2.4).

## Previous-retro follow-through

From [Epic 1's retrospective](../epic-accounts-and-permissions/epic-accounts-and-permissions-retrospective.md) Action items:

| Item (owner) | Landed? | Evidence |
| --- | --- | --- |
| A1 Low-privilege DB role without table ownership or `TRUNCATE` on `audit_event` (Dev, HM) | **Not done; still open** (launch check) | No migration or README change adds a role. Epic 2 kept the same connection and owner (plans 2.1-2.5). Carried into A2 below. |
| A2 Daily backups and a restore test; Neon TLS-only (HM, Dev) | **Not done; still open** (launch check) | No record in any Epic 2 plan. The initiative file still lists Neon's restore window as an open question. Carried into A2 below. |
| A3 Remove the old `hiring-dashboard` Worker (HM) | **No evidence found; still open** | Not mentioned in any Epic 2 plan or commit. Carried into A2 below. |
| A4-A10 Hardening (Dev) | **Done** in story 1.3 | Story 1.3 plan, PRs #4 and #5 (before Epic 2's first merge, as asked). |
| A11 Mask typed sign-in addresses (HM) | **Masking done** in story 1.3. **Erasure handling for older rows still undecided.** | Epic 1 retro A11; no later decision found. Carried into A2 below. |
| A12 Main-only preview deploys, GitHub-enforced (HM) | **Built** in story 1.3 follow-up. The workflow uses environment `preview`, and the in-file guard fails off `refs/heads/main`. Whether a repository admin has set the environment's branch rule is **not visible to this run**. | `.github/workflows/deploy-preview.yml` lines 56-71 |
| A13 Record each story's preview check in its plan (PO, HM) | **Done for Epic 2.** All six plans hold a dated record. | F-P4 |
| Story 6.1 (story 1.3's review F2, "Admin changes wait out a concurrent demotion") | **Still open:** backlog in Epic 6. Its trigger is before a second admin is added. Epic 2 added no admin, so the trigger has not fired. | `tickets.py status`: 6.1 backlog |

## Action items

**Owners:**
- **HM:** the hiring manager.
- **Dev:** the developer (Amelia, `bmad-agent-dev`) through the normal build loop.
- **PO:** Sofia (`bmad-agent-po`).
- **UX:** Sally (`bmad-agent-ux-designer`).

Every item is **proposed**. Nothing here was applied by the retrospective. The hiring manager's answers are recorded under Open questions.

| # | Action | Owner | When | Source |
| --- | --- | --- | --- | --- |
| A1 | **CI migrations story (Epic 6, story 6.2):** a job in the GitHub `preview` environment runs `drizzle-kit migrate` after the tests and before the deploy, using a Neon URL environment secret. The story first does a dry run to show nothing is pending: Neon's `__drizzle_migrations` holds ids 1-7 and 9 (8 was deleted), and Drizzle compares hashes and `when`, not ids. Write the method into the README. **Decided by the hiring manager 2026-12-14: option A.** The hiring manager adds the secret by hand. | PO tickets it; Dev builds; HM adds the secret | Before the next migration | F-P1; Q1 |
| A2 | **Launch check story (Epic 6, story 6.3)**, so AD-12 has an owner. It carries Epic 1's A1 (DB role), A2 (backups and restore test, Neon TLS-only) and A3 (old Worker), and A11's erasure rule. It adds Vision's data terms (AD-19, the launch check's external service), confirming R2 and Neon encryption at rest (INV-10), the production cron (F-R3), and a real ZIP near the 50 MB limit (2.4 review #3). **Decided by the hiring manager 2026-12-14.** | PO tickets it; HM and Dev run it | Ticket now; run before the first real applicant | F-R3; Epic 1 A1-A3, A11; Q2 |
| A3 | **Import and text-search hardening story (Epic 6, story 6.4):** tell the hiring manager when an import saved its rows but not all its files, and make a second Confirm safe (F-R1). Scale the sweep for bulk imports (F-R2). Put the permission check first in the import and upload routes (F-R4). Add the missing import-side tests (F-R6). Split `import-wizard.tsx` by step while there. **Decided by the hiring manager 2026-12-14:** Epic 6, so Epic 2 closes cleanly. | PO tickets it; Dev builds | Before the next import | F-R1, F-R2, F-R4, F-R6; Q3 |
| A4 | Choose a darker colour for the setup page's stage numbers (`#8b8885`, lighter than DESIGN.md rule 7's `#6d6a66`). Dev applies it. | UX decides; Dev applies | Next UX session; applied with the first Epic 3 UI story | `_bmad-output/deferred-work.md`; 2.6 review #3; Q5 |
| A5 | Before a re-test on the preview, confirm the deploy run for the merge has finished. Keep a Safari preview check for any viewer or file-serving change. | HM, with BMad HQ | Ongoing | F-P2 |
| A6 | When two parallel stories both add a migration, name the order in both plans before the builds start. | PO | At refinement of each epic | F-P3 |
| A7 | **Spec reconciliation:** add story 2.6 to the epic file's Story Coverage Matrix and record its mid-epic decision in Notes. **Done 2026-12-14** by Sofia at the epic close. 2.2's plan Verification still says "0004" (it means 0006); it stays as written, because a done ticket's files are not edited (F-S4). | PO | Done at the epic close | F-S1, F-S4 |

## Decision records

These decisions pass the test (hard to reverse, surprising without context, a real trade-off, and not already recorded in an AD). They were **proposed** to the hiring manager:

1. **Inline PDFs are served without the CSP sandbox; every other file keeps it.** 2.2 plan Design Notes and Implementation Notes; PR #13 (`6861dce`); E02-REQ-18; INV-1.
2. **Only the scanned pages of a PDF go to Vision, as a temporary PDF built with pdf-lib, with a 7.5 MB limit.** 2.5 plan Review Triage Log #3 and Design Notes; `e97633e`; E02-REQ-44; AD-19.
3. **"Stored encrypted" means platform encryption at rest, not app-level encryption, so Postgres can still search the text.** 2.5 story Notes; arch-epic; E02-REQ-44; INV-10.
4. **Imports save first and then store files one at a time, to stay inside the Worker's 128 MB.** 2.4 plan Design Notes; `2b9c6ea`; AD-22. F-R1 is the cost of this choice.

Proposed location: `docs/decisions/adr-<slug>.md`. **Hiring manager, 2026-12-14: none written.** All four stay proposed here, and no ADR file was written.

## Acceptance verdict

**Verdict: accepted-with-open-items** (criteria **declared**). This is the machine verdict, **confirmed by the hiring manager on 2026-12-14**.

Evidence against `Done when`:

| Done when | Met? | Evidence |
| --- | --- | --- |
| On the deployed preview, the hiring manager opens a test role, adds a candidate, uploads documents, writes a note, rates, moves stages with reasons and records the hire, with no spreadsheet. | Yes | Preview checks recorded in plans 2.1, 2.2 and 2.3 |
| Every document for that test hire is in its profile, and the candidate list shows each application's document count (OKR-3 epic bar, E02-REQ-61). | Yes | 2.2 preview check (count drops on remove); `documents.spec.ts` |
| Marking a role Filled or Closed requires the emailed-attachment count and shows it on the role page (OKR-3, E02-REQ-41). | Yes | 2.1 preview check ("Emailed attachments: 2"); `roles.spec.ts` |
| Automated tests show a test interviewer reading, writing and editing only their own notes and searching, refused every other change, with each refusal in the access log (INV-1, INV-9, E02-REQ-43). | Yes, with F-R4's small gap | Integration tests in each story; e2e interviewer checks; re-run here |
| Documents sit in private storage and download only through a 5-minute link given after the permission check (INV-10, AD-6, E02-REQ-19). | Yes | 2.2 Cloudflare steps (bucket private, no public URL); `/files` tests; preview check |
| An exported search imports into a role after a preview, and a search for a word in a scanned PDF finds its candidate (E02-REQ-34, E02-REQ-44). | Yes | 2.4 preview check with the real CSVs and ZIPs; 2.5 preview check with the first live Vision call |

Requirements: all 69 are traced and tested. Invariants:
- INV-1: met.
- INV-6: removed documents and their text are kept for E06, and decision dates are stored.
- INV-9: met. The F-R4 gap is open.
- INV-10: TLS everywhere. Encryption at rest is an assumption until the launch check (A2).

OKR-3: the epic bar is met, and the count at close is built. The first real reading comes when a real role is Filled or Closed.

None of the open items blocks closing the epic for a test-data preview. F-R1 and F-R2 must be fixed before the next import (A3).

## Open questions

Asked of the hiring manager through BMad HQ, and all answered on 2026-12-14:
- **Q1 (how future migrations run):** option A. A CI job in the GitHub `preview` environment runs `drizzle-kit migrate` after the tests and before the deploy, using a Neon URL environment secret that the hiring manager adds by hand. It is built as an Epic 6 story before the next migration, with a dry run first (A1).
- **Q2 (owner for AD-12):** yes. A Launch check story in Epic 6 holds every open launch item (A2).
- **Q3 (import and search issues):** yes. The Import and text-search hardening story goes in Epic 6, not Epic 2. The real imports for both searches have already run and passed, so it is due before the next import (A3).
- **Q4 (verdict and ADRs):** accepted-with-open-items is confirmed. No ADRs are written; the four proposed ones stay in this retro.
- **Q5 (stage-number colour):** yes. Sally picks the colour at the next UX session, and Dev applies it with the first Epic 3 UI story (A4).

Nothing is left open in this retrospective.

## Closure

On 2026-12-14, after the hiring manager accepted this retrospective, Sofia (`bmad-agent-po`) did the following:
- Filed stories 6.2 (Migrations run in CI before each preview deploy), 6.3 (Launch check before the first real applicant) and 6.4 (Import and text-search hardening) in Epic 6.
- Recorded the decisions in the epic file's Notes.
- Added story 2.6 to the epic's coverage matrix.
- Set the epic's status to `done`.
