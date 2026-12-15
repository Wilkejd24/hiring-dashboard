---
id: 9
type: story
title: "Export the whole system"
parent: epic-records-and-safeguards
covers: [E06-REQ-18, E06-REQ-19, E06-REQ-20, E06-REQ-21]
invariants: [INV-1, INV-7, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
after: [8]
refined: true
hitl: false
risk: high
---

# Export the whole system

## Description

An admin downloads one ZIP holding every role, every message template, the staff list and, for every candidate, exactly the folder story 6.8's single export holds. It is the church's full copy of its hiring data (INV-7) and the weekly export the operations envelope names. The ZIP streams candidate by candidate, so the Worker holds one candidate's record and one file chunk at a time.

## Requirements

Who may export

- **E06-REQ-18 — Admins only:** The hiring dashboard shall grant the new permission `record.export_all` to the admin app role only.
- **E06-REQ-18 — Whole system:** WHEN a user with `record.export_all` requests `GET /records/export/system`, the hiring dashboard shall download one ZIP named `hiring-dashboard-export-<YYYY-MM-DD UTC>.zip`.
- **E06-REQ-21 — Export refused:** IF a user without `record.export_all` (a hiring manager or interviewer) requests it, THEN the hiring dashboard shall answer 403 and record one refused `record.exported` event.
- **E06-REQ-18 — Private download:** The response shall carry `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `Content-Disposition: attachment`; no session is 401; a cross-site request is 403 with nothing read.

What the ZIP holds

- **E06-REQ-18 — Roles:** `roles.json` shall hold every role with its setup versions, its share links (label, created, revoked; never the token hash) with their viewers, and its legal holds (active and released).
- **E06-REQ-18 — Templates:** `templates.json` shall hold every message template, retired ones included.
- **E06-REQ-18 — Staff:** `users.json` shall hold each staff user's id, name, email, app role, active flag and dates, and nothing of sessions, accounts or sign-in links.
- **E06-REQ-18 — Candidates:** For every person, `candidates/<person id>/` shall hold exactly what the single-candidate export holds (`README.txt`, `record.json`, `documents/…`).
- **E06-REQ-19 — Readable:** A top-level `README.txt` shall say what the export is, when, by whom (name), the layout, and the retention note; dates in JSON are ISO 8601 UTC, staff ids carry names.
- **E06-REQ-18 — Streamed:** The ZIP shall be written candidate by candidate; a candidate deleted after the export started is left out.
- **E06-REQ-18 — Permission kept:** IF the admin loses `record.export_all` while the ZIP is being written, THEN the download shall stop.

Recorded

- **E06-REQ-20 — Export recorded:** WHEN the export downloads, the hiring dashboard shall record one allowed `record.exported` event with details `{scope: "system", roleCount, templateCount, userCount, candidateCount, applicationCount, documentCount}`; the candidates inside write no events of their own.

Where to find it

- **E06-REQ-18 — Button:** WHERE the user has `record.export_all`, the Records page shall show "Download everything (ZIP)" with a one-line explanation; others do not see it.
- README: a short "Export" section (what is in it, who can, ZIP layout).

## Verify

- Integration: an admin's ZIP holds roles.json (every role, versions, links and viewers without token hashes, role holds), templates.json, users.json (no session data), and one folder per candidate equal to that candidate's single export; one `record.exported` system event with counts; a hiring manager is refused (403) and recorded.
- Permissions test: `record.export_all` is the admin's only.

## Notes

- Decision: 2026-12-15 the hiring manager limited the whole-system export to admins: a new permission `record.export_all`.
