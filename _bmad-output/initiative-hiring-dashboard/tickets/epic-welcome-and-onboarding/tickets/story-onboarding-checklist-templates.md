---
id: 3
type: story
title: "Onboarding checklist templates"
parent: epic-welcome-and-onboarding
covers: [E08-REQ-14, E08-REQ-15, E08-REQ-16, E08-REQ-17, E08-REQ-18, E08-REQ-19, E08-REQ-20, E08-REQ-21, E08-REQ-54, E08-REQ-58]
okrs: []
invariants: [INV-9]
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md]
after: ["epic-ux-overhaul"]
refined: true
hitl: false
risk: medium
---

# Onboarding checklist templates

## Description

The hiring manager keeps onboarding checklist templates under Settings → Onboarding, starting from an editable "New staff member" template.

**Lane:** S. **Size:** M. **Data:** Yes: `onboarding_template`, `onboarding_template_task`, and `company_file` for task attachments. **Personal data:** No.
**Screens:** Settings → Onboarding tab: template list, template editor, task dialog.

## Requirements

- **E08-REQ-14 — Permission:** The hiring dashboard shall add the permission `onboarding.manage`, granted to the hiring manager and admin. Interviewers shall not have it.
- **E08-REQ-15 — Templates:** The hiring dashboard shall let a user with `onboarding.manage` create, rename, retire and restore onboarding templates under Settings → Onboarding.
- **E08-REQ-16 — Tasks:** Each template task shall have:
  - a title (1–120 characters) and optional details (up to 2,000 characters);
  - an assignee type: Hiring manager, a named staff user, or New hire;
  - a due day, a whole number from −60 to 90, relative to the start date;
  - optional "only if the role works with minors" and "only if the role is ministerial" flags;
  - for New hire tasks, a kind.
- **E08-REQ-17 — New hire task kinds:** A New hire task shall be one of:
  - **Read and acknowledge**, with one attached file;
  - **Upload a file**;
  - **Give your details** (the D12 fields);
  - **Just do it** (a tick box).
- **E08-REQ-18 — Attached files:** The hiring dashboard shall store a template task's file with the document rules of `src/core/document-types.ts` (types and size). It shall be a company file, not an applicant document.
- **E08-REQ-19 — Order:** The hiring dashboard shall list a template's tasks by due day, then by the order the user set.
- **E08-REQ-20 — Starter template:** The hiring dashboard shall offer one starter template ("New staff member") that the hiring manager can edit, with these tasks:
  - send the welcome (day −14);
  - prepare the workspace and keys (day −3);
  - church email account (day −3);
  - staff handbook acknowledged (new hire, day −3);
  - emergency contact (new hire, day −3);
  - child-safety policy acknowledged (new hire, day −3, minors only);
  - first-day welcome (day 0);
  - 30-day check-in (day 30).
- **E08-REQ-21 — Retired templates:** A retired template shall not be offered when starting onboarding. Copies already made from it shall be unchanged.
- **E08-REQ-54 — Access layer:** Every read and write in this epic shall go through the data access layer and record access events with ids, enums and counts only (INV-9).
- **E08-REQ-58 — Copy:** No UI copy shall name a vendor or a real person. Fill-ins follow E05 (`{first name}`, `{role title}`, `{sender name}`), plus `{start date}` and `{welcome link}`.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log stays append-only; votes stay append-only; notes are never deleted; legal holds work as before.
- Must not change: the "Never" list — no scoring, no AI ranking, no automatic rejection, and no message sent because of a stage change.
- Type and colour follow the staff-app and applicant rules in `docs/brand/DESIGN.md`.
- A migration takes the next free number at merge time; a parallel lane that merged first means renumbering before merge.

### Files this story owns

- `db/migrations/<next>_onboarding_templates.sql (new)`
- `src/hiring/schema.ts (template tables, company file)`
- `src/hiring/onboarding-templates.ts (new)`
- `src/access/onboarding-templates.ts (new)`
- `src/identity/permissions.ts (`onboarding.manage` for hiring manager and admin)`
- `app/(staff)/settings/onboarding/** (new)`
- `app/(staff)/settings/tabs.ts (one new tab)`
- `tests/integration/onboarding-templates.test.ts (new)`
- `tests/e2e/onboarding-templates.spec.ts (new)`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E08-REQ-14 | Interviewer opens Settings → Onboarding | Refused page | Integration |
| E08-REQ-16 | Due day 91 | Refused: range −60 to 90 | Integration |
| E08-REQ-18 | Attach a 30 MB file | Refused by the document rules | Integration |
| E08-REQ-20 | Fresh database | Starter template with its 8 tasks | Integration |
| E08-REQ-21 | Retire a template | Not offered when starting onboarding | Integration |

Verify: On the preview, open Settings → Onboarding on a laptop, edit the starter template, add a minors-only task with a PDF, and retire and restore a copy.

### Safari and iPhone check (person, on the preview)

On the preview, open Settings → Onboarding on a laptop, edit the starter template, add a minors-only task with a PDF, and retire and restore a copy.

## References

- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md
- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/epic-welcome-and-onboarding.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md, sections Requirements, Data and Rules
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, sections Recommendations A and B
- design — docs/brand/DESIGN.md, App typography (staff app) and Interactive states

## Notes

- Decision: 2026-12-15 (hiring manager, 2026-12-15, accepted as recommended): E08-OQ-1 — assignees are dashboard users, the hiring manager role, or the new hire (D14).
- This is the only story in Epic 8 that changes `src/identity/permissions.ts`.
