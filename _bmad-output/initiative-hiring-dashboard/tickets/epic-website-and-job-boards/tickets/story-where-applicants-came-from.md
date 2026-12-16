---
id: 1
type: story
title: "Where applicants came from"
parent: epic-website-and-job-boards
covers: [E13-REQ-01, E13-REQ-02, E13-REQ-03, E13-REQ-04, E13-REQ-05]
okrs: []
invariants: [INV-3, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/epic-website-and-job-boards.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/research-website-and-job-boards.md, docs/brand/DESIGN.md]
after: ["12.4"]
refined: false
hitl: false
risk: medium
---

# Where applicants came from

## Description

Every application sent through the public form records where the applicant came from. The source comes from a tagged link (`?source=indeed`) or, failing that, from the board that sent them. Staff see it where Source already shows. This is the base the later stories use: the website kit tags its links `website`, and the boards page counts applications per board.

**Data:** no migration. The label goes in the existing `application.source` column (free text, up to 80 characters, staff-editable; D13-4). **Size:** S. **After:** Epic 12 story 4 (12.4), so all of Epic 12 has merged. Story 12.2 creates `job-posting.tsx` and story 12.3 changes the job pages and `src/access/public.ts`.
**Design:** no visible change for applicants. Staff see the label in today's Source places. [DESIGN.md](../../../../../docs/brand/DESIGN.md).
**Measure (epic, not an OKR):** at least 90% of public applications have a known source, read at each hire's close.

## Requirements

- **E13-REQ-01 — Capture on the jobs pages.**
  - New client component `app/(apply)/jobs/source-capture.tsx`, mounted once in `app/(apply)/jobs/layout.tsx`. It renders nothing.
  - On load, it reads `source` from the page URL, or `utm_source` when `source` is absent.
  - It normalizes the value with `normalizeSource` from `src/hiring/sources.ts`: lower case; keep only `a–z`, `0–9`, `-` and `_`; cut to 40 characters; empty becomes no value.
  - A present, non-empty value is written to `sessionStorage` under one key (for example `ccc.applySource`). It replaces any stored value.
  - It runs on `/jobs` and `/jobs/<id>`, so the value survives moving from the list to a job and to the form in the same tab.
  - The `/embed/jobs` part of this requirement is built in story 2 (its links carry the source to `/jobs`).
- **E13-REQ-02 — Fall back to the referring site.**
  - Only when the URL has no source and `sessionStorage` holds none, the component reads `document.referrer`.
  - It maps the referrer's host to a source key with `sourceFromReferrer` in `src/hiring/sources.ts`. A host matches its listed domain or any subdomain of it.
  - Known hosts: `indeed.com` → `indeed`; `linkedin.com`, `lnkd.in` → `linkedin`; any `google.<tld>` → `google`; `facebook.com`, `fb.com` → `facebook`; and the church boards in the kit's list: `churchstaffing.com` → `churchstaffing`; `ministryjobs.com` → `ministryjobs`; `churchjobs.net` → `churchjobsnet`; `churchjobfinder.com`, `churchleaders.com` → `churchjobfinder`.
  - Any other referrer, the app's own origin, or an empty referrer gives no source. Nothing is stored then.
  - The raw referrer is never stored or sent.
- **E13-REQ-03 — Send and label on the server.**
  - `src/hiring/intake-form.ts`: add `INTAKE_FIELDS.source = "source"`. Never use the name `website`: that is the honeypot field.
  - `apply-form.tsx`: a hidden `<input name="source">` filled from `sessionStorage` before submit. When there is none, the field is empty.
  - `apply/route.ts` reads the field like the other text fields. `src/access/public.ts` passes it to the intake untouched.
  - New `src/hiring/sources.ts` holds one list of known sources: key, label, and referrer domains. At least: `indeed` "Indeed", `linkedin` "LinkedIn", `google` and `google_jobs_apply` "Google", `facebook` "Facebook", `website` "Church website", `churchstaffing` "ChurchStaffing", `ministryjobs` "MinistryJobs", `churchjobsnet` "ChurchJobs.net", `churchjobfinder` "ChurchJobFinder", `churchjobscafe` "Church Jobs Cafe", `email` "Email".
  - `sourceLabel(raw)` normalizes again (the server never trusts the browser), then returns the list's label. An unknown value returns `Other (<value>)`. An empty value returns null.
  - `submitApplicationTx` in `src/hiring/intake.ts` passes that label as `source` to `addCandidateTx`, replacing today's `source: null`. Only the public form does this.
- **E13-REQ-04 — Staff see and edit it.**
  - The label shows where `application.source` shows today: the profile's details, the Source column on the role list, and Edit details.
  - Staff can still edit it. A staff edit replaces the label and is never overwritten by the intake.
  - A repeat application (same email and role) saves nothing new, so it does not change the stored source.
- **E13-REQ-05 — Intake unchanged.**
  - The form's visible fields, Turnstile, rate limits, acknowledgment email and audit stay as they are.
  - A missing, empty, unknown or over-long source never refuses or delays an application.
  - The `application.applied` audit details do not gain the source.

## Invariants & Boundaries

- INV-3 — hidden from outsiders: no indexing or header change on any page.
- INV-9 — every access recorded: the audit events and their details do not change.
- No third-party script, cookie or tracking pixel. `sessionStorage` only, per tab.
- No change to Epic 12's share links: they stay untagged (D13-4).
- Imports and staff-added candidates keep their own source handling.

### Files this story owns

- `src/hiring/sources.ts` (new)
- `app/(apply)/jobs/source-capture.tsx` (new), `app/(apply)/jobs/layout.tsx` (mount only)
- `src/hiring/intake-form.ts` (`INTAKE_FIELDS.source` only)
- `app/(apply)/jobs/[roleId]/apply-form.tsx` (hidden field only)
- `app/(apply)/jobs/[roleId]/apply/route.ts` and `src/access/public.ts` (pass the field through)
- `src/hiring/intake.ts` (store the label; replaces `source: null`)
- `tests/integration/sources.test.ts` (new), `tests/e2e/application-source.spec.ts` (new); extend `tests/integration/intake.test.ts` for the stored label

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E13-REQ-01 normalize | `" Indeed "`, `"LinkedIn<script>"`, 60 × `a`, `"%%%"` | `indeed`, `linkedinscript`, 40 × `a`, no value | integration (pure) |
| E13-REQ-01 utm | `/jobs?utm_source=Google_Jobs_Apply` then open a job and apply | Source "Google" | e2e |
| E13-REQ-01 precedence | `/jobs?source=indeed&utm_source=linkedin` | Source "Indeed" | e2e |
| E13-REQ-01 carry | `/jobs?source=linkedin`, click a job, apply | Source "LinkedIn" | e2e |
| E13-REQ-02 referrer | Land on `/jobs/<id>` with referrer `https://www.indeed.com/viewjob` and no query | Source "Indeed" | e2e (set `referer`) |
| E13-REQ-02 unknown | Referrer `https://example.org/` | No source | integration (pure) + e2e |
| E13-REQ-03 label | `sourceLabel("churchstaffing")`, `sourceLabel("Weekly-Bulletin")`, `sourceLabel("")` | "ChurchStaffing", "Other (weekly-bulletin)", null | integration (pure) |
| E13-REQ-03 server | POST with `source=<b>x</b>` | Stored "Other (bxb)"; application accepted | integration |
| E13-REQ-03 none | Plain link, no referrer | `application.source` is null | e2e |
| E13-REQ-04 | Staff edit the source to "Referral" | "Referral" shows on the profile and role list | e2e |
| E13-REQ-05 | Same honeypot, Turnstile, rate-limit and repeat cases as today with a source set | Same responses and audit rows as today | existing intake tests pass |
| All | typecheck, lint, `npm test`, full `npm run e2e -- --trace off` | Pass | CI + local |

Verify: on the preview, open `/jobs?source=indeed`, go to a job, apply, and see Source "Indeed" on the new profile. Apply again from a plain link with another email and see no source.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/epic-website-and-job-boards.md, sections Requirements (Story 1) and Decisions (D13-4)
- research — _bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/research-website-and-job-boards.md, section 6 Source tracking
- design — docs/brand/DESIGN.md

## Notes

- Deviation: the epic names `tests/unit/sources.test.ts`. Vitest only runs `tests/integration/**/*.test.ts`, so the pure tests go in `tests/integration/sources.test.ts`.
- Deviation: `src/hiring/intake-form.ts` is added to the files. `INTAKE_FIELDS` lives there, and the honeypot already uses the field name `website`.
- Assumption: keys for the church boards (`churchstaffing`, `ministryjobs`, `churchjobsnet`, `churchjobfinder`, `churchjobscafe`) are chosen here. Story 4's board list must use the same keys, so its counts match.
- Assumption: Church Jobs Cafe has no referrer domain here; the research does not give its site address. Its tagged apply link (`?source=churchjobscafe`) still works.
- Assumption: `email` → "Email" is in the list for links the hiring manager sends by email. It costs one line.
- Decision (John, 2026-12-16): yes. A referrer whose host is the host of `CHURCH.website` (`src/core/church.ts`), with or without `www.`, counts as `website` ("Church website"). If `CHURCH.website` is empty, skip this rule.
- Note: the app sends `Referrer-Policy: no-referrer`, so moves inside the app carry no referrer. That is why the referrer is read only when nothing is stored.
