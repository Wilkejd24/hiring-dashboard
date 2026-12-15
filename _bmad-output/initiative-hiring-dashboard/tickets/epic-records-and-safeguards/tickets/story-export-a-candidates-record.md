---
id: 8
type: story
title: "Export a candidate's record"
parent: epic-records-and-safeguards
covers: [E06-REQ-16, E06-REQ-17, E06-REQ-19, E06-REQ-20, E06-REQ-21]
invariants: [INV-1, INV-7, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
after: [6]
refined: true
hitl: false
risk: high
---

# Export a candidate's record

## Description

The hiring manager (or an admin) downloads one ZIP holding a candidate's complete record: every application across every role with everything that hangs off it, as one JSON file, plus every document the candidate has, under its own name, and a short README. The church owns its data (INV-7): this is how it takes one person's record out of the app, for a subject request, a dispute, or before a purge. The download is a staff route that streams the ZIP, so the Worker never holds every file at once. Story 6.9 builds the whole-system export from the same builder.

## Requirements

Who may export

- **E06-REQ-16 — One candidate:** WHEN a user with `record.manage` (hiring manager, admin) requests `GET /records/export/candidates/<personId>`, the hiring dashboard shall download one ZIP named `candidate-<last 8 characters of the person id>-<YYYY-MM-DD UTC>.zip` holding that candidate's complete record and documents.
- **E06-REQ-16 — Unknown candidate:** IF the person does not exist (or the id is not a UUID), THEN the hiring dashboard shall answer 404 and record no event.
- **E06-REQ-16 — Private download:** The export response shall carry `Cache-Control: no-store`, `X-Robots-Tag: noindex` and `Content-Disposition: attachment`.
- **E06-REQ-16 — Signed in, from the app:** IF the request has no staff session, THEN the hiring dashboard shall answer 401; IF the browser marks it cross-site, THEN 403 with nothing read.
- **E06-REQ-21 — Export refused:** IF a user without `record.manage` (an interviewer) requests an export, THEN the hiring dashboard shall answer 403 and record one refused `record.exported` event.

What the ZIP holds

- **E06-REQ-17 — Complete record:** `record.json` shall hold the person; every application of the person (all roles) with its role (id, title, status), stage (id and name), setup version, outcome, history, notes, writeup, committee feedback, votes, messages, logged contacts, candidate steps with their submissions, form answers, assessment results, safeguard checks, share-link memberships (link id and label), personal-link issue dates (never the token hash), and documents; and every legal hold (active or released) on the person or on one of their roles.
- **E06-REQ-17 — Only this candidate:** `record.json` shall hold no row that belongs to another candidate.
- **E06-REQ-17 — Staff names:** WHERE a row names a staff user (author, actor, sender, placer…), `record.json` shall give that user's name beside the id.
- **E06-REQ-17 — Removed documents:** `record.json` shall list removed documents too, flagged `removed: true` with when and by whom.
- **E06-REQ-17 — No audit log:** The export shall not include audit events.
- **E06-REQ-17 — Guard:** A test shall fail when a table that references `application` or `person` (directly, or through another such table) is not covered by the export.
- **E06-REQ-19 — Readable:** Each document shall sit at `documents/<document id>-<sanitized original file name>` with its exact stored bytes; dates in `record.json` shall be ISO 8601 UTC.
- **E06-REQ-19 — README:** `README.txt` shall say what the export is, when it was made, who made it (by name), and the retention note (the dashboard purges on its schedule; this copy is outside it).
- **E06-REQ-19 — Missing file:** IF a document's stored file is missing, THEN `record.json` shall mark it `fileMissing: true` and the ZIP shall still download.

Recorded

- **E06-REQ-20 — Export recorded:** WHEN an export downloads, the hiring dashboard shall record one allowed `record.exported` event with details `{scope: "candidate", personId, applicationCount, documentCount}`: ids and counts only (INV-9, AD-4).

Where to find it

- **E06-REQ-16 — Button:** WHERE the user has `record.manage`, the profile's Records card shall show "Download record (ZIP)", and the Records page shall explain what an export holds and where to start one.

## Invariants

- INV-1: the data is read through `src/access/` with `withAccess` (permission, then audit, refusals recorded).
- INV-7: the church can take a candidate's complete record out at any time.
- INV-9: one audit event per export, ids and counts only; logs never carry applicant data.

## Verify

- Integration: two candidates, each with a row in every applicant table; candidate A's ZIP (unzipped with fflate) holds every row of A and nothing of B, and every document's exact bytes; an interviewer is refused (403) and recorded; one `record.exported` event with counts; an unknown person is 404 with no event.
- Guard: a pg catalog query lists every table with a foreign key reaching `application` or `person`; each is covered by the export.
- E2E: the hiring manager clicks "Download record (ZIP)" on a profile and a download starts with a `.zip` name.

## Notes

- Decision: 2026-12-15 the hiring manager set single-candidate export to `record.manage` (hiring manager and admin).
- `committee_feedback` and `application_vote` (Epic 3, PR #55) landed during the build: the guard test caught them and both are exported.
