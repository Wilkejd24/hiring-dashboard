---
id: 5
type: story
title: "Find a candidate"
parent: epic-candidate-profiles-and-notes
covers: [E02-REQ-37, E02-REQ-38, E02-REQ-39, E02-REQ-44, E02-REQ-45, E02-REQ-42, E02-REQ-43, E02-REQ-50]
okrs: []
invariants: [INV-1, INV-9, INV-10]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/epic-2-screens.html, docs/brand/DESIGN.md]
after: [2, 3, '1.2']
refined: true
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
- **Text is applicant data:** The hiring dashboard shall serve extracted document text only through the access checks of its document.
- **Audit names:** The data access layer shall record candidate.searched with the role filter and result ids, never the search words.
- **System actor:** The data access layer shall record document.text_extracted with the system actor and the extraction status.
- **Audit details:** The data access layer shall record only ids, enum values and counts in audit event details.
- **Header search:** The hiring dashboard shall show a candidate search box in the staff header on every staff page.
- **Minimum length:** IF a search has fewer than 2 characters, THEN the hiring dashboard shall ask for at least 2.
- **Snippets:** The hiring dashboard shall show, under each result, each match source with about 12 words around the match.
- **Scanned pages only:** The hiring dashboard shall send the OCR service only PDF pages under 20 characters of text, at most 20 per document.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-9` (Every access recorded), `INV-10` (Data protected)
- Must not change: S2's upload, preview and download behavior; extraction runs after a document is saved.
- Must not change: removed documents stay out of results (E02-REQ-53).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-44 | Upload a text PDF, a Word file and a scanned PDF | Text extracted from each; OCR used on the scan | Integration test with a recorded OCR response |
| E02-REQ-45 | Upload a PNG and a .doc; OCR service fails on a fully scanned PDF | All three marked not searchable; documents still saved | Integration test with a failing adapter |
| Scanned pages only | PDF with 3 text pages and 2 scanned pages | Only the 2 scanned pages sent to OCR; method mixed | Integration test with a fake OCR adapter |
| System actor | Extraction finishes | document.text_extracted logged with the system actor | Integration test |
| E02-REQ-37 | Search a name, an email, a note word and a document word | Each finds its candidate | Integration test |
| E02-REQ-38 | Search with and without a one-role limit | All roles, then only that role | Integration test |
| E02-REQ-39 | Search a word found only in the reference letter | Result names the reference letter | End-to-end test |
| Must not change (removed) | Search a word found only in a removed document | No result | Integration test |
| Text is applicant data | Request text or search without permission; check database encryption | Request refused and logged; platform encryption at rest confirmed at the launch check | Integration test; launch check |
| Header search, Minimum length | Type "S" in the header box; then "Spanish" | Asks for 2 characters; then opens results | End-to-end test |
| Snippets | Search a word in a resume and a note | "In Resume.pdf" and "In a note by Chad" lines with the word highlighted | End-to-end test |
| Permission rows, E02-REQ-43 | Test interviewer searches | Same results as the hiring manager | End-to-end test with captured email |
| E02-REQ-50, E02-REQ-42 | Admin searches; every search | Allowed; candidate.searched logged | Automated test |

Verify: On the deployed preview, the hiring manager uploads a scanned PDF and a photo; the PDF's words become searchable and the photo is marked not searchable; searching a word from the PDF across all roles lists the candidate with the matching document named; a test interviewer gets the same results.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, sections Journeys and flows (E02-UJ-7), Seams, Changes to the parent, Open questions
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-4, AD-6, AD-9, AD-11)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md (AD-15, AD-17, AD-18, AD-19)
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md (#search)
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/epic-2-screens.html
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-14 adopted verbatim from the epic PRD's slice map (S5). Builds after S2 (documents) and S3 (notes).
- Waits on story 1.2 because: searches read applicant data through its data access layer.
- Person step: move the preview to Workers Paid; create a Google Cloud project with the Vision API on and an API key restricted to it; set it as `GOOGLE_VISION_API_KEY`.
- Decision: 2026-12-14 OCR is Google Cloud Vision `files:annotate` for scanned PDF pages only: $0 at this volume, synchronous input not stored or used for training (E02-OQ-6, AD-19; hiring manager chose it).
- Decision: 2026-12-14 "stored encrypted" means platform encryption at rest confirmed at the launch check, not app-level encryption, which would break Postgres search (hiring manager).
- Re-check against main 2185eb1: the `Actor` type has only the user kind, so this story adds the system actor (AD-17).
- Builder check: Google's v1 `files:annotate` reference sits under a deprecation path; confirm it before creating the key, and call Document AI OCR instead if it is deprecated (same terms and free tier).
- Decision: 2026-12-14 a backfill marks every earlier document pending, and the 15-minute sweep extracts it (arch-epic, Text extraction).
- Decision: 2026-12-14 screens follow Sally\'s EXPERIENCE.md#search (E02-UX-90..97): header search box, "In" role menu, one result per application with snippets naming the source (hiring manager).
- Decision: 2026-12-14 the hiring manager approved this story's requirements and verification.
