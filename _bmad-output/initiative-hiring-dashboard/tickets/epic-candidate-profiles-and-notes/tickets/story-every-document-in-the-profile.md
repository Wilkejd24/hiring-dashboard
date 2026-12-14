---
id: 2
type: story
title: "Every document in the profile"
parent: epic-candidate-profiles-and-notes
covers: [E02-REQ-11, E02-REQ-16, E02-REQ-17, E02-REQ-18, E02-REQ-19, E02-REQ-20, E02-REQ-53, E02-REQ-59, E02-REQ-60, E02-REQ-61, E02-REQ-42, E02-REQ-43, E02-REQ-50]
okrs: [OKR-3]
invariants: [INV-1, INV-6, INV-9, INV-10]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/epic-2-screens.html, docs/brand/DESIGN.md]
after: [1, '1.2']
refined: true
hitl: true
risk: high
---

# Every document in the profile

## Description

Documents upload one or many at a time into private storage, preview in the app, and download by a 5-minute link, so every document for a hire lives in the candidate's profile. A person enables Cloudflare R2 and creates the private bucket and its binding before the build.

## Requirements

- **E02-REQ-16 — Upload documents:** The hiring dashboard shall let the hiring manager attach documents to an application.
- **E02-REQ-17 — Several at once:** WHEN the hiring manager selects several files in one upload, the hiring dashboard shall attach each file as a separate document.
- **E02-REQ-20 — Refused file:** IF a file exceeds 25 MB or is not PDF, Word, plain text, JPEG or PNG, THEN the hiring dashboard shall refuse the file.
- **E02-REQ-60 — One file refused:** IF one file in a multi-file upload is refused, THEN the hiring dashboard shall attach the other files and name the refused file.
- **E02-REQ-59 — Storage refuses upload:** IF file storage refuses an upload, THEN the hiring dashboard shall show an error and save no document record.
- **E02-REQ-18 — Preview in the app:** WHEN a user opens a PDF or image document, the hiring dashboard shall show the document in the page without a download.
- **E02-REQ-19 — Short-lived download:** WHEN a user downloads a document, the hiring dashboard shall give a download link that expires after 5 minutes.
- **E02-REQ-53 — Remove a document:** WHEN the hiring manager removes a document, the hiring dashboard shall hide the document from the profile and keep it for E06 retention.
- **E02-REQ-61 — Document count:** The hiring dashboard shall show each application's document count on the role's candidate list.
- **E02-REQ-42 — Every access recorded:** The hiring dashboard shall read and change roles, applications, documents, notes and ratings only through the data access layer from E01.
- **E02-REQ-43 — Interviewer limits:** IF an interviewer tries any change other than writing or editing their own note, THEN the hiring dashboard shall refuse it and record the refusal.
- **E02-REQ-50 — Admins:** The hiring dashboard shall give admins every hiring manager permission in this epic.
- **E02-REQ-11 — Resume on add:** WHEN the hiring manager adds a candidate with a resume file, the hiring dashboard shall attach the resume as a document.
- **Private files:** The hiring dashboard shall store documents only in a private bucket with no public address.
- **Link after check:** The data access layer shall check `candidate.view` and record document.downloaded before giving a download link.
- **Permission rows:** The hiring dashboard shall check `document.manage` for uploads and removals, granted to hiring manager and admin only.
- **Audit names:** The data access layer shall record document.uploaded, document.previewed, document.downloaded and document.removed.
- **Audit details:** The data access layer shall record only ids, enum values and counts in audit event details.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-6` (Kept one year), `INV-9` (Every access recorded), `INV-10` (Data protected)
- Must not change: S1's records and permissions; story 1.2's audit behavior.
- Must not change: no text extraction or search; S5 adds them. No purge; E06 owns it.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-11 | Add a candidate with a resume file | Resume listed as a document on the new application | End-to-end test |
| E02-REQ-16, E02-REQ-17 | Drop a resume, cover letter and reference letter at once | Three separate documents on the application | End-to-end test |
| E02-REQ-20, E02-REQ-60 | Same upload plus a 60 MB video, a .exe, and a .exe renamed to .pdf | Three attach; the other three refused by name with the reason | End-to-end test |
| E02-REQ-20 | Upload a .doc file | Attached and downloadable | Integration test |
| E02-REQ-59 | File storage adapter refuses the write | Error shown; zero document records | Integration test with a failing adapter |
| E02-REQ-18 | Open a PDF and a PNG; open a Word file | PDF and PNG shown in the page; Word offers a download | End-to-end test |
| E02-REQ-19, Link after check | Download; reuse the link after 5 minutes | First works and is logged; later refused | Integration test with a fixed clock |
| Private files | Request the object by bucket address without a link | Refused | Manual check on preview |
| E02-REQ-53 | Remove a duplicate resume | Hidden from profile; still stored; document.removed in the access log | Integration test |
| E02-REQ-61 | Role candidate list after the uploads and removal | Count shows 3, then 2 | End-to-end test |
| E02-REQ-43, Permission rows | Test interviewer uploads or removes; downloads | Upload and removal refused and logged; download allowed | End-to-end test with captured email |
| E02-REQ-50, E02-REQ-42 | Admin uploads; every action above | Allowed; matching audit events | Automated test |

Verify: On the deployed preview, the hiring manager drops three files and a 60 MB file on a profile: three attach and the large one is refused by name; a PDF previews in the page; a download link stops working after 5 minutes; removing a document lowers the count on the role's candidate list.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md, sections Journeys and flows (E02-UJ-3), Rules, edge cases and failure modes, Seams
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-4, AD-6, AD-9, AD-11)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md (AD-15, AD-16)
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md (#documents)
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/epic-2-screens.html
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-14 adopted verbatim from the epic PRD's slice map (S2).
- Waits on story 1.2 because: the download link is handed out only after its permission check and audit (AD-4, AD-6).
- Person step: enable R2 on the church's Cloudflare account, create the private bucket and its `DOCUMENTS` binding, and set the `FILE_LINK_SECRET` secret before the build starts.
- Decision: 2026-12-14 the resume field on the add-candidate form (E02-REQ-11) is built here, because file storage arrives in this story; S1 builds the other optional fields.
- Decision: 2026-12-14 whichever of S2 and S3 is built second checks that uploads and removals appear in the profile history (E02-REQ-32).
- Decision: 2026-12-14 files go through one adapter in `src/platform/files.ts`, and downloads use a signed 5-minute app link, never a bucket address (AD-16).
- Decision: 2026-12-14 "Word" means .docx and .doc; .doc files upload and download but are not searchable (AD-17, hiring manager).
- Decision: 2026-12-14 screens follow Sally\'s EXPERIENCE.md#documents (E02-UX-38..51): Word and plain-text files download only, like Word; the viewer steps between documents; the resume chosen on the add form becomes the first document.
- Note: E02-UX-48 says the storage service refuses an expired link; under AD-16 the app\'s `/files` route refuses it. Same outcome for the user.
- High risk check: a reviewer confirms on the preview that no page or API response carries a bucket address, and that a copied link fails for a signed-out browser after 5 minutes.
- Decision: 2026-12-14 the hiring manager approved this story's requirements and verification.
- Decision: 2026-12-14 the hiring manager confirmed the changes from Winston's and Sally's designs to this story.
- From 2.3: profile history (app/(staff)/roles/[roleId]/applications/[applicationId]/history-card.tsx) shows document_added/document_removed as generic 'uploaded a document' / 'removed a document'; add the file name there if wanted. The profile page puts Documents in the left column at order-2 (Notes order-1, Details order-3, Other applications order-4, History order-5). Migration 0005 is 2.3's; 2.2 keeps 0004.
