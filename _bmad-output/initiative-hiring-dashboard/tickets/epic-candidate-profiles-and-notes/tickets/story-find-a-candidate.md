---
id: 5
type: story
title: "Find a candidate"
parent: epic-candidate-profiles-and-notes
covers: [E02-REQ-37, E02-REQ-38, E02-REQ-39, E02-REQ-44, E02-REQ-45, E02-REQ-42, E02-REQ-43, E02-REQ-50]
okrs: []
invariants: [INV-1, INV-9, INV-10]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
after: [2, 3, '1.2']
refined: false
hitl: true
risk: medium
---

# Find a candidate

## Description

The hiring manager and interviewers search across roles by name, email, notes and document text, including scanned PDFs read by OCR. A person sets up the OCR service account Winston chooses.

## Requirements

- **E02-REQ-44 — Read document text:** WHEN a user uploads a PDF, Word or plain-text document, the hiring dashboard shall extract its text, using OCR on scanned PDF pages.
- **E02-REQ-45 — Text not read:** IF text extraction fails or the document is an image, THEN the hiring dashboard shall mark the document "not searchable".
- **E02-REQ-37 — Search candidates:** The hiring dashboard shall let the hiring manager and interviewers search candidates by name, email address, note text and document text.
- **E02-REQ-38 — Search scope:** The hiring dashboard shall search across all roles unless the user limits the search to one role.
- **E02-REQ-39 — Match shown:** WHEN a search matches document text, the hiring dashboard shall name the matching document in the result.
- **E02-REQ-42 — Every access recorded:** The hiring dashboard shall read and change roles, applications, documents, notes and ratings only through the data access layer from E01.
- **E02-REQ-43 — Interviewer limits:** IF an interviewer tries any change other than writing or editing their own note, THEN the hiring dashboard shall refuse it and record the refusal.
- **E02-REQ-50 — Admins:** The hiring dashboard shall give admins every hiring manager permission in this epic.
- **Permission rows:** The hiring dashboard shall check `candidate.search` for searches, granted to interviewer, hiring manager and admin.
- **Text is applicant data:** The hiring dashboard shall store extracted document text encrypted at rest, under the same access checks as its document.
- **Audit names:** The data access layer shall record candidate.searched with the search words, and document.text_extracted.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-9` (Every access recorded), `INV-10` (Data protected)
- Must not change: S2's upload, preview and download behavior; extraction runs after a document is saved.
- Must not change: removed documents stay out of results (E02-REQ-53).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-44 | Upload a text PDF, a Word file and a scanned PDF | Text extracted from each; OCR used on the scan | Integration test with a recorded OCR response |
| E02-REQ-45 | Upload a PNG; OCR service fails on a scan | Both marked not searchable; documents still saved | Integration test with a failing adapter |
| E02-REQ-37 | Search a name, an email, a note word and a document word | Each finds its candidate | Integration test |
| E02-REQ-38 | Search with and without a one-role limit | All roles, then only that role | Integration test |
| E02-REQ-39 | Search a word found only in the reference letter | Result names the reference letter | End-to-end test |
| Must not change (removed) | Search a word found only in a removed document | No result | Integration test |
| Text is applicant data | Read stored text directly; request it without `candidate.view` | Stored encrypted; request refused and logged | Integration test |
| Permission rows, E02-REQ-43 | Test interviewer searches | Same results as the hiring manager | End-to-end test with captured email |
| E02-REQ-50, E02-REQ-42 | Admin searches; every search | Allowed; candidate.searched logged | Automated test |

Verify: On the deployed preview, the hiring manager uploads a scanned PDF and a photo; the PDF's words become searchable and the photo is marked not searchable; searching a word from the PDF across all roles lists the candidate with the matching document named; a test interviewer gets the same results.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, sections Journeys and flows (E02-UJ-7), Seams, Changes to the parent, Open questions
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-4, AD-6, AD-9, AD-11)
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-14 adopted verbatim from the epic PRD's slice map (S5). Builds after S2 (documents) and S3 (notes).
- Waits on story 1.2 because: searches read applicant data through its data access layer.
- Person step: create the account and key for the OCR service Winston chooses, and add the key to the hosting config.
- Unknown: E02-OQ-6 which OCR service runs on the current hosting (AD-9, AD-11), at what cost, and whether it keeps applicant data; Winston, in a fresh chat.
- Assumption: documents uploaded before this story ships get their text extracted once when it ships.
