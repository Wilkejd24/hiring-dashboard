---
id: 4
type: story
title: "Import and text-search hardening"
parent: epic-records-and-safeguards
covers: []
invariants: [INV-1, INV-6, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-bring-in-hires-under-way.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-bring-in-hires-under-way-plan.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-find-a-candidate.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-find-a-candidate-plan.md, docs/brand/DESIGN.md, README.md]
after: ['2.4', '2.5']
refined: false
hitl: false
risk: medium
---

# Import and text-search hardening

## Description

An import that saves its candidates but not all their files tells the hiring manager, and a second Confirm finishes it without adding anyone twice (F-R1). Imported documents become searchable within an agreed time (F-R2). The import and upload routes check permission before anything else, so every interviewer attempt is recorded (F-R4). Tests cover the import side of extraction, history and search (F-R6). Source: Epic 2 retro action A3.

## Requirements

Unfinished imports (F-R1)

- **Run remembered:** WHEN an import's applications are saved, the import service shall save, in the same transaction, an import run naming the role, the CSV's fingerprint and each file to attach.
- **Fingerprint only:** The import run shall hold a SHA-256 fingerprint of the CSV, never its rows.
- **File marked:** WHEN a file of an import run is attached or refused for a lasting cause, the import service shall mark that file done in the run.
- **Run finished:** WHEN every file of an import run is done, the import service shall mark the run finished and clear its file list.
- **Honest failure:** IF storing files fails after the applications are saved, THEN the import route shall answer with the saved count, the attached count and the files not attached.
- **Never "nothing imported":** IF the applications were saved, THEN the import route shall not answer "Nothing was imported".
- **Lost answer:** IF the Confirm request gets no answer, THEN the wizard shall say the import may have saved and that Confirm again adds no one twice.
- **Preview finds it:** WHEN the hiring manager previews a CSV whose fingerprint matches an unfinished run for the role, the wizard shall show the finish view (Q2).
- **Finish view:** The finish view shall show the run's date, the saved candidate count and the count of files not yet attached.
- **Finish, no new rows:** WHEN the hiring manager confirms an unfinished run, the import service shall create no application.
- **Finish attaches the rest:** WHEN the hiring manager confirms an unfinished run, the import service shall attach each of its files not yet done from the chosen ZIP.
- **No duplicate file:** IF the run's application already holds a document with the file's stored name, THEN the import service shall mark the file done without storing it again.
- **One at a time:** IF another request is still storing an import run's files, THEN the import service shall refuse the finish with "This import is still saving files. Try again in a minute."
- **Role notice:** WHILE a role has an unfinished import run not being stored, the role page shall show the run's date, its unattached file count and how to finish it (Q3).
- **Recorded:** WHEN the hiring manager finishes an import run, the data access layer shall record `candidate.import_finished` with the run id and counts only.

Text sweep sized for imports (F-R2)

- **Searchable in time (Q1):** WHEN an import stores 200 readable text documents, the text sweep shall finish extracting all of them within 30 minutes.
- **Sweep schedule:** The Worker's cron shall start the text sweep every 5 minutes.
- **Sweep size:** WHEN the sweep runs, it shall extract up to 40 documents in batches of 5.
- **Sweep time budget:** IF a sweep run has run for 4 minutes, THEN it shall claim no further batch.
- **Untried rows sooner:** The sweep shall take a `pending` row never attempted once it was last touched over 1 minute ago.
- **Retries unchanged:** The sweep shall take a `pending` row already attempted only once it was last touched over 5 minutes ago.

Permission first (F-R4)

- **Import route:** WHEN a signed-in staff user posts to the import route, the route shall check `candidate.import` before reading the body's length, size or form.
- **Upload route:** WHEN a signed-in staff user posts to the document upload route, the route shall check `document.manage` before reading the body's length, size or form.
- **Refusal recorded:** IF an interviewer posts an oversize, length-less or malformed import or upload, THEN the route shall answer 403 and record the refusal (E02-REQ-43, INV-9).

Import-side tests (F-R6)

- **Import extracts:** WHEN an import stores files, the import route shall start their text extraction after it answers.
- **History entry (E02-REQ-32):** WHEN an import attaches a file, the profile history shall show that document with the hiring manager and the time.
- **Search finds imports (E02-REQ-37):** WHEN an imported PDF, Word or Indeed page has been extracted, search shall find its candidate by a word in it.

Wizard split

- **Split by step (A3):** The import wizard shall keep its current steps, texts and behaviour after it is split into one component per step.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-6` (Kept one year), `INV-9` (Every access recorded)
- Must not change: the preview, matching, duplicate and skip rules of story 2.4; a finished import re-imported with the same CSV behaves as today.
- Must not change: the upload path, file checks and `document.uploaded` event of story 2.2; text extraction rules, attempts and OCR limits of story 2.5.
- Must not change: audit details hold ids, enum values and counts only (AD-15): never names, emails, file names or CSV values.
- Boundary: the ZIP is never stored on the server; finishing needs the same ZIP chosen again.
- Boundary: no Cloudflare Queue, Workflow or dashboard setting; the cron change ships in `wrangler.jsonc` with the deploy (Q4).
- Boundary: schema change is one expand-only Drizzle migration `0009` adding the import run table; no drop or rename.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Failure after save | Storage throws on file 2 of 3 | Answer lists 3 saved, 1 attached, 2 not attached; run unfinished | Integration test |
| Second Confirm | Same CSV and ZIP after the failure above | No new application; 2 more files attached; run finished; one document per file | Integration test |
| No-email rows | CSV rows without email, second Confirm | Still one application per row | Integration test |
| File already stored | Document stored but run not marked | Finish marks it done; no second document | Integration test |
| Concurrent finish | Run being stored by another request | Refused with "still saving files"; nothing stored | Integration test |
| Fresh wizard | New preview of the same CSV | Finish view with date and counts | Integration + e2e test |
| Role notice | Unfinished run on the role | Notice with date, count, how to finish; gone once finished | e2e test |
| Lost answer | Network fails on Confirm | Wizard shows "may have saved" message, Confirm stays | e2e test (route aborted) |
| 200 files in 30 min | 200 synthetic text documents, sweep run every 5 simulated minutes | All `searchable` by the run at minute 30 | Integration test (fake clock) |
| Sweep budget | Batches past 4 minutes | No further claim | Unit test |
| Interviewer oversize | Interviewer posts 60 MB length to import and upload | 403; refused event recorded | Integration test |
| Interviewer malformed | Interviewer posts no length, bad form | 403; refused event recorded | Integration test |
| Import extraction | Import with PDF, .docx and Indeed HTML | After-response task extracts all three | Integration test (`setAfterResponseForTests`) |
| History | Imported file | `document_added` history entry with actor | Integration test |
| Search | Word from each imported file | Candidate found | Integration test |
| Wizard split | Existing import e2e suite | Passes unchanged | e2e test |

Verify: On the preview after merge, the hiring manager imports a synthetic CSV and ZIP, cuts the network during Confirm, sees the "may have saved" message, confirms again, and sees each file once on each profile; 30 minutes later a word from an imported file finds its candidate.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/epic-records-and-safeguards.md
- retrospective — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md, Findings F-R1, F-R2, F-R4, F-R6; Action items A3
- story — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-bring-in-hires-under-way.md
- story — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-find-a-candidate.md
- plan — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-find-a-candidate-plan.md, Review Triage Log #5
- design — docs/brand/DESIGN.md, "App typography (staff app)"
- platform — https://developers.cloudflare.com/workers/platform/limits/, Duration (cron 15 min wall time; `waitUntil` 30 s after the response) and CPU time (30 s default per invocation)

## Notes

- Decision: 2026-12-14 the hiring manager placed this story in Epic 6, not Epic 2, so Epic 2 closes cleanly; due before the next import (the real imports for both searches already ran and passed).
- Open question (Q1): what "reasonable time" is for a 200-file import to become searchable. Proposal: 30 minutes. Today it is about 10 hours (5 documents per 15-minute run). The after-response step gets only 30 seconds; a cron run has 15 minutes of wall time but 30 seconds of CPU by default, so a run is capped at 40 documents and 4 minutes. Every 5 minutes, 40 per run: 200 files in 5 runs, under 30 minutes with margin. Options: A) 30 minutes (recommended); B) 1 hour, keeping the 15-minute cron with up to 70 per run (more CPU risk per run); C) 10 minutes, a cron every minute (more overlapping runs, little gain for an occasional import).
- Open question (Q2): how an interrupted import is finished. A) the app remembers an unfinished import by the CSV's fingerprint for that role until its files are attached; choosing the same CSV and ZIP again, in the same wizard or a new one, finishes it and adds no one (recommended); B) only the same open wizard can finish it; closing the page loses the way back.
- Open question (Q3): how the hiring manager is told. A) the wizard's "may have saved" message plus a notice on the role page until the import is finished (recommended); B) the wizard message only.
- Open question (Q4): the cron changes from every 15 to every 5 minutes in `wrangler.jsonc`, deployed by CI like 2.5's cron. A) ship it in code (recommended); B) treat it as a Cloudflare setting the hiring manager changes.
- Assumption: the wizard split (A3, "while there") is in scope and changes no behaviour.
- Assumption: the import run's file list holds file names and paths (as `document` rows hold names) and is cleared when the run finishes; erasure follows the Epic 1 A11 rule decided in story 6.3.
- Assumption: a run whose ZIP no longer holds a file stays unfinished with that file listed; the hiring manager can leave it (the notice stays) — a "dismiss" is out of scope.
