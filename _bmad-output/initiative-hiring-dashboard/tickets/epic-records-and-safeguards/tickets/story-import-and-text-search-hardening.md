---
id: 4
type: story
title: "Import and text-search hardening"
parent: epic-records-and-safeguards
covers: []
invariants: [INV-1, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-bring-in-hires-under-way.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-find-a-candidate.md, docs/brand/DESIGN.md]
after: ['2.4', '2.5']
refined: true
hitl: false
risk: low
---

# Import and text-search hardening

## Description

Sized for how the app is used: one initial import of a handful of applicants. An import that saved its candidates never says "Nothing was imported", and a lost answer tells the hiring manager to check the candidate list before trying again (F-R1, messages only). The import and upload routes check permission first, so every interviewer attempt is recorded (F-R4). Tests cover the import side of extraction, history and search (F-R6). The text sweep stays as it is (F-R2). Source: Epic 2 retro action A3.

## Requirements

Honest import messages (F-R1)

- **Saved, files failed:** IF storing files fails after the applications are saved, THEN the import route shall answer with the saved count, the attached count and the files not attached.
- **Never "nothing imported":** IF the applications were saved, THEN the import route shall not answer "Nothing was imported".
- **Lost answer:** IF the Confirm request gets no answer, THEN the wizard shall say "The import may have saved. Check the role's candidate list before trying again."
- **Lost answer link:** IF the Confirm request gets no answer, THEN the wizard shall show a link to the role's candidate list.

Permission first (F-R4)

- **Import route:** WHEN a signed-in staff user posts to the import route, the route shall check `candidate.import` before reading the body's length, size or form.
- **Upload route:** WHEN a signed-in staff user posts to the document upload route, the route shall check `document.manage` before reading the body's length, size or form.
- **Refusal recorded:** IF an interviewer posts an oversize, length-less or malformed import or upload, THEN the route shall answer 403 and record the refusal (E02-REQ-43, INV-9).

Import-side tests (F-R6)

- **Import extracts:** WHEN an import stores files, the import route shall start their text extraction after it answers.
- **History entry (E02-REQ-32):** WHEN an import attaches a file, the profile history shall show that document with the hiring manager and the time.
- **Search finds imports (E02-REQ-37):** WHEN an imported PDF, Word or Indeed page has been extracted, search shall find its candidate by a word in it.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-9` (Every access recorded)
- Must not change: story 2.4's preview, matching, duplicate and skip rules; story 2.2's upload path and checks; story 2.5's extraction rules and the 15-minute sweep.
- Must not change: audit details hold ids, enum values and counts only (AD-15).
- Boundary: no migration, no cron or Cloudflare change, no wizard split.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Failure after save | Storage throws while files are stored | Answer: saved count, attached count, files not attached; never "Nothing was imported" | Integration test |
| Lost answer | Network fails on Confirm | "may have saved" message and candidate-list link | e2e test (route aborted) |
| Interviewer oversize | Interviewer posts a 60 MB length to import and upload | 403; refused event recorded | Integration test |
| Interviewer malformed | Interviewer posts no length, or a bad form | 403; refused event recorded | Integration test |
| Import extraction | Import with PDF, .docx and Indeed HTML | After-response task extracts all three | Integration test (`setAfterResponseForTests`) |
| History | Imported file | Document entry in history with actor and time | Integration test |
| Search | A word from each imported file | Candidate found | Integration test |

Verify: On the preview after merge, the hiring manager imports a synthetic CSV and ZIP with a few files; each profile shows its files in history, and a word from an imported file finds its candidate in search.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/epic-records-and-safeguards.md
- retrospective — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md, Findings F-R1, F-R2, F-R4, F-R6; Action items A3
- story — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-bring-in-hires-under-way.md
- story — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-find-a-candidate.md
- design — docs/brand/DESIGN.md, "App typography (staff app)"

## Notes

- Decision: 2026-12-14 the hiring manager placed this story in Epic 6, not Epic 2, so Epic 2 closes cleanly; due before the next import (the real imports for both searches already ran and passed).
- Decision: 2026-12-14 the hiring manager (directly, in the story session) said imports are rare: only the initial one, with a handful of applicants. Scope cut to honest messages (F-R1), permission first (F-R4) and import-side tests (F-R6).
- Decision: 2026-12-14 F-R2 needs no change: a handful of files is read right after the import or by the 15-minute sweep (5 per run) within about 30 minutes. "Reasonable time" for a 200-file import is no longer a question.
- Dropped: 2026-12-14 resuming an interrupted import (new table, second-Confirm finish, role-page notice): with a handful of applicants the hiring manager checks the candidate list by hand.
- Dropped: 2026-12-14 splitting the import wizard by step (A3 "while there"): no user benefit.
- Risk: low; the change is messages, route order and tests.
