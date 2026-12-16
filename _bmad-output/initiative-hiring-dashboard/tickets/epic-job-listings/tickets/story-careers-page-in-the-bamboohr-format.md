---
id: 2
type: story
title: "Careers page in the BambooHR format"
parent: epic-job-listings
covers: [E11-REQ-05, E11-REQ-06, E11-REQ-07, E11-REQ-08, E11-REQ-09, E11-REQ-10, E11-REQ-11]
okrs: []
invariants: [INV-3]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-job-listings/ux-job-listings/ux-job-listings.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-job-listings/ux-job-listings/mockups/job-listings.html, docs/brand/DESIGN.md, _bmad-output/research-bamboohr-structure/digests/hiring-ats-r1-1.md]
after: []
refined: true
hitl: false
risk: medium
---

# Careers page in the BambooHR format

## Description

A role gets three optional listing fields (department or ministry area, location, employment type), set in Setup. The public careers list and job page are rebuilt in a BambooHR-style format in our own words: church header, "Open positions" count, filters, positions grouped by department, and a job page with a clear "Apply for this job", all WCAG 2.1 AA and good on a phone.

**Migration:** **0041** (assigned by HQ). **Size:** M. **Merge order:** builds in parallel with story 1; rebase on main after story 1 merges and before running the axe checks (they import `tests/e2e/axe.ts` from story 1).
**Design:** [design notes](../ux-job-listings/ux-job-listings.md) D1–D10, D13, D14 and the "careers list", "job page" and "Accessibility" sections; mockup `job-listings.html?s=list | filtered&open=1 | empty | job | job-errors`; screenshots 01–05.

## Requirements

- **E11-REQ-05 — Listing fields.**
  - Migration `db/migrations/0041_role_listing.sql` (generate with `npm run db:generate`, file renamed/numbered 0041, with its `meta` snapshot and journal entry): `role.department text NULL`, `role.location text NULL`, `role.employment_type text NULL` with a check `employment_type in ('full_time','part_time','contract','temporary','internship')`. No backfill.
  - `src/hiring/model.ts`: `EMPLOYMENT_TYPES` in that order with labels Full-time, Part-time, Contract, Temporary, Internship, and `LISTING_FIELD_MAX_LENGTH = 80`.
  - `rolePublicSchema` gains the three fields: trimmed, blank becomes null, department and location at most 80 characters ("Keep it under 80 characters."), type one of the list or null. `updateRolePublicTx` saves and reports them in `fields` (so the existing `role.updated` audit lists them). Filled roles stay refused as today.
  - Setup, Application step (`online-applications-form.tsx`): under a "Job listing" sub-heading above Public description: "Department or ministry area" (text, `<datalist>` of department values already used on other roles), "Location" (text, datalist of used locations), "Employment type" (select: "Not set" + the five). Hint under the group: "Shown on the jobs page. Leave blank to hide." The read-only view lists the three. The dirty check and Save and continue include them. Errors use `FieldError` with `aria-describedby`.
- **E11-REQ-06 — List.** `/jobs`: skip link, top bar (shield + "Christ Community Church" → `/jobs`, "Careers" right), hero (eyebrow "Christ Community Church", h1 "Join our team" in `.brand-headline`, the welcome line from the design notes), the "Open positions" card with count pill, department groups (h3 "Worship and Arts (2)"; groups sorted by name; roles without a department last under "Other positions"; no group headings when no role has a department), rows as whole links (title in `--accent` 600, `MapPin` location and `Clock` type, each only when set; `ChevronRight`), footer. Content width 960px. `listedRolesTx` returns the three fields (`PublicRole` gains `department`, `location`, `employmentType`); order within a group stays by title.
- **E11-REQ-07 — Filters.** A client component given the listed roles. A `form role="search" aria-label="Filter positions"` with native labelled selects Department, Location, Employment type; each select only when there are at least two distinct non-null values for it; the form hides when none qualifies. Changing a select filters in place (no navigation), updates `?department=&location=&type=` with `history.replaceState`, and updates a `role="status"` line ("Showing all 6 positions" / "Showing 2 of 6 positions"). Initial state is read from the URL. "Clear filters" (ghost) shows when a filter is set. Below 760px the form sits in a `<details>` "Filter positions" (closed by default, shows the active-filter count; open by default from 760px). With JavaScript off every role shows.
- **E11-REQ-08 — Empty states.** Nothing open: count 0, no filters, `BriefcaseBusiness` icon, "No positions are open right now." and "New roles are posted here first. Please check back soon." (keep `data-testid="no-jobs"`). Filters match nothing: "No positions match these filters." with a secondary "Clear filters".
- **E11-REQ-09 — Job page.** `/jobs/[roleId]`: "All jobs" back link (`ChevronLeft`, 44px); department eyebrow; h1 title (`.brand-headline`); meta line; below 760px a full-width primary "Apply for this job" link to `#apply-form`; content cards "About this role" (description, line breaks kept), "How it works" (today's content and disclosure, unchanged), "Apply for this job" (`id="apply-form"`, the existing form, "Fields marked * are required."). From 760px a sticky `aside aria-label="Job summary"` with primary "Apply for this job" and a `dl` of Department / Location / Type (rows only when set). "Apply for this job" links work without JavaScript; with JavaScript they scroll (no smooth scroll under reduced motion) and focus the first field. The sticky bar (`sticky-apply`) is labelled "Apply for this job" and shows only while both the in-page Apply link and the form are out of view. The "not taking applications" page uses the list's empty card and "See open positions".
- **E11-REQ-10 — Error summary.** When the server returns field errors, the form shows, above the first field, a `role="alert"` box with `tabindex="-1"`, heading "There is 1 problem with your application" / "There are N problems with your application", one link per error (in field order) to the field's id, and moves focus to it. Field messages, `aria-invalid` and `aria-describedby` stay. Messages and server checks are unchanged.
- **E11-REQ-11 — Accessibility.** `app/(apply)/layout.tsx` keeps only what `/jobs` and `/my` share plus a skip link ("Skip to main content", visible on focus, first in tab order) and `main id="main"`. Move the current header and 672px column into `app/(apply)/my/layout.tsx` unchanged (so `/my` looks exactly as today) and give `/jobs` its own `app/(apply)/jobs/layout.tsx` (960px header, footer). One h1 per page; h2 sections; h3 groups. 44px targets on phones; 16px inputs on phones; no sideways scroll at 320px. `noindex` unchanged.
- **Icons:** add `Clock` and `MapPin` to `app/ui/icons.tsx` (alphabetical). Nothing else in that file.

## Invariants & Boundaries

- INV-3: every public page stays `noindex, nofollow`.
- Must not change: intake rules, Turnstile, honeypot, rate limits, form field names, `INTAKE_FIELDS`, acknowledgment email, `listedRolesTx` listing rule (Open and taking applications), audit action names.
- `/my` pages look and behave exactly as today (layout move only).
- Our own wording; no BambooHR names, logos or phrases.

### Files this story owns

- `db/migrations/0041_role_listing.sql` (new) and `db/migrations/meta/**` entries for it
- `src/hiring/schema.ts` (three columns), `src/hiring/model.ts` (types, labels, max length), `src/hiring/roles.ts` (schema, update, summary fields), `src/hiring/intake.ts` (public role fields), `src/access/public.ts` and `src/access/roles.ts` (types and pass-through only, if needed)
- `app/(staff)/roles/actions.ts` (`updateRolePublicAction` only)
- `app/(staff)/roles/[roleId]/setup/online-applications-form.tsx`, `app/(staff)/roles/[roleId]/setup/page.tsx` (Application step only)
- `app/(apply)/layout.tsx`, `app/(apply)/jobs/**`, `app/(apply)/my/layout.tsx` (new)
- `app/ui/icons.tsx` (add `Clock`, `MapPin` only)
- `tests/e2e/apply.spec.ts` (update the names this story changes: h1 "Jobs" → "Join our team", "View and apply" → the job title link, sticky "Apply" → "Apply for this job")
- `tests/e2e/job-listings.spec.ts` (new), `tests/integration/role-listing.test.ts` (new)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E11-REQ-05 save | Setup, Application step: department "Worship and Arts", location "Main campus", type Full-time; Save and continue | Saved; reload shows them; `role.updated` audit lists the three fields | integration + e2e |
| E11-REQ-05 limits | 81-character department; a type not in the list | Field error on department; type refused | integration |
| E11-REQ-05 null | Blank fields | Stored as null; the job row omits them | integration |
| E11-REQ-06 | 3 listed roles in 2 departments, 1 with no department | Groups by name, "Other positions" last; rows link to `/jobs/<id>`; count 3 | e2e |
| E11-REQ-07 | Pick Department | Only that group shows; status "Showing 2 of 3 positions"; URL has `?department=`; reload keeps it; Clear filters restores all | e2e |
| E11-REQ-07 hide | All listed roles share one location | No Location select | e2e |
| E11-REQ-07 phone | 390 wide | Filters inside a closed "Filter positions" disclosure | e2e |
| E11-REQ-08 | No listed roles / filter matches none | `no-jobs` empty state / "No positions match these filters." | e2e |
| E11-REQ-09 | Job page at 1280 and 390 | Back link, h1 title, meta; "Apply for this job" moves focus into the form; aside from 760px; sticky bar below 760px | e2e |
| E11-REQ-10 | Submit with empty email and no resume | Summary "There are 2 problems…" takes focus; each link focuses its field | e2e |
| E11-REQ-11 | `/jobs`, `/jobs` empty, a job page, job page with errors, at 1280 and 390, with `expectNoSeriousA11yIssues` | No serious or critical violations | e2e (axe) |
| E11-REQ-11 keyboard | Tab from page load on `/jobs` | First stop is the skip link; Enter moves focus to `main` | e2e |
| INV-3 | `/jobs` and a job page | `x-robots-tag: noindex, nofollow` | e2e (existing) |
| `/my` | Existing `/my` e2e | Pass unchanged | e2e |
| All | typecheck, lint, `npm test`, full `npm run e2e -- --trace off` | Pass | CI + local |
| Look | 1280 and 390, made-up data | Matches screenshots 01–05 | screenshot in PR |

### iPhone Safari check (person, on the preview)

Open `/jobs`, open the filters, pick a department, open a job, tap "Apply for this job": the page jumps to the form and the keyboard opens on Full name without zooming.
