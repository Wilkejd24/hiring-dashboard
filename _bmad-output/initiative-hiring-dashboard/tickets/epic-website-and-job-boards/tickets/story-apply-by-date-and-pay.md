---
id: 3
type: story
title: "Apply-by date and pay"
parent: epic-website-and-job-boards
covers: [E13-REQ-20, E13-REQ-21, E13-REQ-22, E13-REQ-23, E13-REQ-24]
okrs: []
invariants: [INV-3, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/epic-website-and-job-boards.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/research-website-and-job-boards.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/tickets/story-jobs-found-by-search-engines.md, docs/brand/DESIGN.md]
after: [1]
refined: false
hitl: true
risk: medium
---

# Apply-by date and pay

## Description

A role can carry an **Apply by** date and a **Pay** range. Both show on the job page and go into Google's job data (`validThrough`, `baseSalary`), the two fields Google recommends that are still missing. After the apply-by date, the job leaves the public pages by itself, while the role stays Open in the app with a chip (D13-2).

**Data:** one migration, number assigned by BMad HQ: `role.apply_by`, `role.pay_min`, `role.pay_max`, `role.pay_unit`. **Size:** M. **After:** story 1 (both edit `src/hiring/intake.ts`; this story rebases on it). Epic 12 story 3 created `src/hiring/job-posting-schema.ts`, `app/sitemap.ts` and `src/core/church.ts`.
**Design:** no UX companion for this epic. Follow [DESIGN.md](../../../../../docs/brand/DESIGN.md) Part 2 and the Epic 11 listing fields in the Application step. Epic 12's [search story](../../epic-job-postings/tickets/story-jobs-found-by-search-engines.md) defines the JSON-LD this extends.
**Person:** runs Google's Rich Results Test on a live job and submits the sitemap in Search Console (see Person check).

## Requirements

- **E13-REQ-20 — Fields and validation.**
  - Migration `db/migrations/<n>_role_apply_by_pay.sql` (generated with `npm run db:generate`, with its meta). Number assigned by BMad HQ.
  - Columns, all nullable: `apply_by` (`date`), `pay_min` and `pay_max` (`numeric(10,2)`), `pay_unit` (`text`).
  - Checks: `pay_unit` is null or one of `hour`, `week`, `month`, `year`; `pay_min` is null or > 0; `pay_max` is null or ≥ `pay_min`; `pay_max` needs `pay_min`; `pay_unit` is set exactly when `pay_min` is set.
  - `src/hiring/roles.ts`: the role public input gains `applyBy` (`YYYY-MM-DD` or blank → null) and `payMin`, `payMax`, `payUnit`. Blank amounts become null. Currency is USD only and not stored.
  - Validation messages, on the field: "Enter an amount above $0.", "The top of the range can't be below the bottom.", "Choose per hour, week, month or year.", "Choose today or a later date."
  - The apply-by date must be today or later in church time (`churchDate`, America/Chicago), checked only when the saved value changes. Saving other fields on a role whose date has passed does not fail.
  - A caller that leaves these fields out keeps their saved values, like the Epic 11 listing fields.
  - Setup › Application step (`online-applications-form.tsx`, `setup/page.tsx`): after the Epic 11 listing fields, an "Apply by (optional)" date input and a "Pay (optional)" group: "From" amount, "To" amount (optional), and a unit select ("per hour", "per week", "per month", "per year"). `$` prefix on both amounts. The read-only view shows both lines.
  - `app/(staff)/roles/actions.ts` passes the new form fields to `updateRolePublic`.
- **E13-REQ-21 — Display.**
  - `src/hiring/model.ts` gains `formatPay({ min, max, unit })`: whole dollars without cents, otherwise two decimals; thousands separated; en dash for a range; units "an hour", "a week", "a month", "a year". Examples: "$18–$22 an hour", "$52,000 a year", "$18.50 an hour". No pay gives null.
  - And `formatApplyBy("2027-01-15")` → "Apply by Jan 15, 2027".
  - The job page (`job-posting.tsx`) shows pay in the meta line and in the summary card ("Pay"), and "Apply by <Mon D, YYYY>" in the meta line and summary card.
  - The careers list row (`job-board.tsx`) shows "Apply by <Mon D, YYYY>" when set. `ListedRole` gains `applyBy`.
  - `PublicRole` in `src/hiring/intake.ts` gains `applyBy`, `payMin`, `payMax`, `payUnit`.
- **E13-REQ-22 — Listed only until the apply-by date.**
  - `isListed(role, today)` in `src/hiring/model.ts`: Open, takes applications online, and `applyBy` is null or `applyBy >= today` (`YYYY-MM-DD` church date). Every caller passes `churchDate(now)`.
  - `listedRolesTx` in `src/hiring/intake.ts` adds the same date condition to its query. So `/jobs`, `/embed/jobs` and the sitemap (which read through `src/access/public.ts`) drop the job. Change `app/sitemap.ts` only if it does not read through there.
  - `publicRoleTx` returns null for such a role, so `/jobs/<id>` returns Epic 12's 404.
  - The intake refuses it: `submitApplication` records `intake.refused` with reason `not_listed` and answers 404 "This role isn't taking applications right now." The locked-row check in `src/hiring/candidates.ts` (origin `applied`) uses the same rule, so a submission racing the date is refused too.
  - Role header (`role-header.tsx`): when a role is Open, takes applications online, and its apply-by date has passed, a chip "Apply-by date passed · not listed" with a "Change date" link to `/roles/<id>/setup?step=2`, for users with `role.manage`. View posting and Copy link are hidden, as for any unlisted role.
  - Setup's listing status line says "Not listed: the apply-by date has passed." in that case.
- **E13-REQ-23 — JobPosting JSON-LD.** In `src/hiring/job-posting-schema.ts`:
  - `validThrough`: when `applyBy` is set, the end of that day in church time as ISO 8601 with its offset, for example `2027-01-15T23:59:59-06:00` (summer dates use `-05:00`).
  - `baseSalary` when pay is set: `{ "@type": "MonetaryAmount", currency: "USD", value: { "@type": "QuantitativeValue", unitText: "HOUR" | "WEEK" | "MONTH" | "YEAR", value } }` for a single amount, or `minValue` and `maxValue` for a range. Amounts are numbers, not strings.
  - Both are left out when not set. Nothing else in the JSON-LD changes.
- **E13-REQ-24 — Audit.**
  - Changing the apply-by date or pay records `role.updated` like the other listing fields (INV-9). The `fields` detail names `applyBy` and `pay` (one name for the four pay columns). Values are not recorded.
  - Saving the same values records nothing.

## Invariants & Boundaries

- INV-3 — hidden from outsiders: a role past its apply-by date is in no indexable page, the sitemap or the JSON-LD.
- INV-9 — every access recorded: listing changes are audited with field names only.
- The role's status does not change when the date passes (D13-2). No scheduled job is added; the rule is read at request time.
- Pay is optional and shown whenever it is entered (D13-3). No currency other than USD.
- Filled roles stay uneditable as today.

### Files this story owns

- `db/migrations/<n>_role_apply_by_pay.sql` + meta (new)
- `src/hiring/schema.ts` (role columns and checks only)
- `src/hiring/model.ts` (`isListed` with date; `formatPay`, `formatApplyBy`)
- `src/hiring/roles.ts` (input schema and `updateRolePublicTx`)
- `src/hiring/intake.ts` (public role fields; listed-roles query)
- `src/hiring/candidates.ts` (the applied-origin listing check only)
- `src/hiring/job-posting-schema.ts` (`validThrough`, `baseSalary`)
- `app/(staff)/roles/actions.ts`, `app/(staff)/roles/[roleId]/setup/online-applications-form.tsx`, `app/(staff)/roles/[roleId]/setup/page.tsx` (Application step)
- `app/(staff)/roles/[roleId]/role-header.tsx` (passed-date chip; `isListed` call)
- `app/(apply)/jobs/job-board.tsx` and `app/(apply)/jobs/[roleId]/job-posting.tsx` (apply-by and pay display)
- `app/sitemap.ts` (only if it does not read listed roles through `src/access/public.ts`)
- Tests: extend `tests/integration/role-listing.test.ts` and Epic 12's JSON-LD test; new `tests/e2e/apply-by-and-pay.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E13-REQ-20 save | Pay 18 to 22 per hour, apply-by in 10 days | Saved; read-only view shows both | integration + e2e |
| E13-REQ-20 invalid | From 0; to below from; to without from; date yesterday (changed) | Field messages as listed; nothing saved | integration |
| E13-REQ-20 unchanged past | Role with a past apply-by; edit only the location | Saves | integration |
| E13-REQ-20 db | Insert `pay_max` < `pay_min` directly | Check constraint rejects | integration |
| E13-REQ-21 format | (18, 22, hour), (52000, null, year), (18.5, null, hour) | "$18–$22 an hour", "$52,000 a year", "$18.50 an hour" | integration (pure) |
| E13-REQ-21 page | Listed role with both set | Meta line and summary card show pay and "Apply by …"; list row shows "Apply by …" | e2e |
| E13-REQ-22 boundary | Apply-by = today (church time) | Listed | integration (fixed `now`) |
| E13-REQ-22 passed | Apply-by = yesterday | Not in `/jobs`, `/embed/jobs` or the sitemap; `/jobs/<id>` 404; POST apply 404 with `intake.refused` `not_listed` | integration + e2e |
| E13-REQ-22 chip | Same role, hiring manager | Chip "Apply-by date passed · not listed"; "Change date" opens Setup step 2; no View posting | e2e |
| E13-REQ-23 | Apply-by 2027-01-15; pay 18–22 hour | `validThrough` `2027-01-15T23:59:59-06:00`; `baseSalary` with `minValue` 18, `maxValue` 22, `unitText` HOUR | integration (pure) |
| E13-REQ-23 summer | Apply-by 2027-07-01 | Offset `-05:00` | integration (pure) |
| E13-REQ-23 none | Neither set | No `validThrough`, no `baseSalary`; rest unchanged | integration (pure) |
| E13-REQ-24 | Change pay; save again unchanged | One `role.updated` with `fields` including `pay`; no second event | integration |
| axe | Setup Application step; job page, 1280 and 390 | No serious or critical issues | e2e |
| All | typecheck, lint, `npm test`, full `npm run e2e -- --trace off` | Pass | CI + local |

Verify: on the preview, set pay $18–$22 an hour and an apply-by date on a listed role, and see both on the job page and in the JSON-LD. Set the date to yesterday in the database and see the job gone from `/jobs`, with a 404 on its page.

### Person check after deploy

1. Make sure `src/core/church.ts` is filled in (an Epic 12 story 3 step).
2. In Google Search Console, verify the jobs domain (DNS TXT record) and submit `/sitemap.xml` (20 minutes, needs DNS access).
3. Run Google's Rich Results Test on one live job with pay and an apply-by date: JobPosting is valid, and `validThrough` and `baseSalary` show with no errors.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/epic-website-and-job-boards.md, sections Requirements (Story 3), Decisions (D13-2, D13-3) and Person steps
- research — _bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/research-website-and-job-boards.md, section 2 Google for Jobs
- sibling contract — _bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/tickets/story-jobs-found-by-search-engines.md, E12-REQ-11, E12-REQ-12, E12-REQ-13
- design — docs/brand/DESIGN.md, Part 2

## Notes

- Deviation: `src/hiring/candidates.ts` is added to the files. Its intake check calls `isListed` on the locked role row, so that row must carry `apply_by` for the refusal to hold.
- Deviation: `listedRolesTx` filters in SQL and does not call `isListed`, so the date rule is written in both places. A test checks they agree.
- Deviation: tests go under `tests/integration` (vitest runs only that folder); the epic's "tests" has no folder named.
- Assumption: `numeric(10,2)` for amounts, read as numbers in `src/hiring`. Amounts above $99,999,999.99 are refused.
- Assumption: the apply-by "today or later" check runs only when the date changes, so an unrelated save on a role whose date has passed still works.
- Assumption: the audit names the four pay columns as one field, `pay`.
