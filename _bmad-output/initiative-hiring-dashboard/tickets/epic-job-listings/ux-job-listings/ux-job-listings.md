---
title: "Job listings: design notes"
status: "ready for build (decided by Sally under HQ's fast-build brief, 2026-12-16)"
epic: epic-job-listings
mockup: mockups/job-listings.html
screenshots: screenshots/
---

# Job listings: design notes

The hiring manager asked for two things (verbatim): *"First we need to make that page more accessible. There should be an easy way to view the page by clicking a button in the app. Second let's make it look nice and again follow the bamboo hr format."*

"Accessible" is read both ways: **easy to reach from inside the app**, and **WCAG 2.1 AA**. Both are covered.

Mockup: [`mockups/job-listings.html`](mockups/job-listings.html) (`?s=list | filtered | empty | job | job-errors | app-sidebar | app-role | app-menu`). Screenshots at 1280 and 390 wide are in [`screenshots/`](screenshots/); `mockups/shots.cjs` regenerates them. All roles and names are made up.

| Screen | Laptop | Phone |
|---|---|---|
| Careers list | [01-list-laptop](screenshots/01-list-laptop.png) | [01-list-phone](screenshots/01-list-phone.png) |
| List, filtered | [02-list-filtered-laptop](screenshots/02-list-filtered-laptop.png) | [02-list-filtered-phone](screenshots/02-list-filtered-phone.png) |
| Nothing open | [03-list-empty-laptop](screenshots/03-list-empty-laptop.png) | [03-list-empty-phone](screenshots/03-list-empty-phone.png) |
| Job page | [04-job-laptop](screenshots/04-job-laptop.png) | [04-job-phone](screenshots/04-job-phone.png) |
| Form errors | — | [05-job-form-errors-phone](screenshots/05-job-form-errors-phone.png) |
| Sidebar link and Roles button | [06-app-sidebar-and-roles-laptop](screenshots/06-app-sidebar-and-roles-laptop.png) | [06-app-sidebar-and-roles-phone](screenshots/06-app-sidebar-and-roles-phone.png) |
| Role page: View posting, Copy link | [07-app-role-view-posting-laptop](screenshots/07-app-role-view-posting-laptop.png) | [07-app-role-view-posting-phone](screenshots/07-app-role-view-posting-phone.png) |
| Phone user menu | — | [08-app-phone-menu-phone](screenshots/08-app-phone-menu-phone.png) |

## Decisions (made without the hiring manager, per HQ's brief)

| # | Decision | Why |
|---|---|---|
| D1 | **Add three listing fields to a role:** Department (labelled "Department or ministry area"), Location, Employment type. Migration **0041**, all nullable. | None exist today (`role` has only title, description and flags). BambooHR's careers page is built on exactly these three: grouping by department, and location/type on every row. Without them the page cannot follow that format. Nullable, so every existing role keeps working and nothing is forced. |
| D2 | Department and Location are **free text** (up to 80 characters) with suggestions from values already used (`<datalist>`). Employment type is a **fixed list**: Full-time, Part-time, Contract, Temporary, Internship. | A church has a handful of ministry areas and campuses; a Settings screen to manage them is more than this needs. The datalist keeps spelling consistent. A fixed type list makes the filter reliable. |
| D3 | The fields live in role Setup, **Application step** (the "Online applications" card), above the public description, under a "Job listing" sub-heading. | It is the step that already controls what the public sees. No new setup version (these are role columns, like the description). |
| D4 | Filters appear **only when they help**: each filter shows only if at least two different values exist among the listed roles; the whole filter row hides when no filter qualifies. Grouping by department happens only when at least one listed role has a department; roles without one go last under "Other positions". | "Use only data that exists." A filter with one choice is noise. |
| D5 | Filters run **in the browser, in place**, with no page reload and no auto-navigation. The URL keeps the choice (`?department=…&location=…&type=…`, via `history.replaceState`) so a filtered link can be shared. A polite live region says "Showing 2 of 6 positions". Without JavaScript every position shows. | Changing a select must not change context (WCAG 3.2.2). The list is small (tens of roles at most). |
| D6 | On phones the filters fold into a **"Filter positions" disclosure** (native `<details>`), closed by default, with a count of active filters. Open by default from 760px. | Three stacked selects push the first job below the fold on a phone. |
| D7 | The whole row is the link (title is the link text; the meta is inside it). Title in `--accent` 600. No "View and apply" button per row. | BambooHR's format and DESIGN.md "the row is the link". One tab stop per job. |
| D8 | **Job page:** two columns from 760px (content left, a sticky summary card right with "Apply for this job" and Department / Location / Type). One column on phones with "Apply for this job" under the title and the existing sticky bar (relabelled) once that button scrolls out of view. | BambooHR's job page has the same shape: title and meta, apply button, description, then the form. |
| D9 | "Apply for this job" is a **link to `#apply-form`** (works with no JavaScript). With JavaScript it scrolls (smooth unless reduced motion) and puts focus on the first field, as the sticky bar does today. | Brief: "scrolls to the form or jumps to it on phones". |
| D10 | Form errors get an **error summary** at the top of the form: "There are 2 problems with your application", one link per problem to its field, focus moved to the summary. Field errors stay tied with `aria-describedby` and `aria-invalid` (already true today). | WCAG 3.3.1 and 3.3.3; a long form on a phone hides errors below the fold. |
| D11 | **In-app access:** "View job listings" in the laptop sidebar (below a divider, under Settings), in the user menu **on phones only** (the tab bar already has four items; a fifth that leaves the app would crowd it), and as a secondary button in the Roles page header (laptop and phone). All open `/jobs` in a new tab, with an external-link icon and "(opens in a new tab)" for screen readers. Shown to every signed-in staff user: the page is public. | Brief, improved: the Roles page button is the one place every user looks for postings, and it is reachable on a phone without opening a menu. |
| D12 | **Role page:** for a role that is **Open and taking applications online** (the same rule as `/jobs`), two secondary buttons beside the Role menu: "View posting" (new tab) and "Copy link" (copies the full `https://…/jobs/<id>`; the button reads "Copied" for 4 seconds and the shared saved message says "Link copied"). If the clipboard is refused, a small dialog shows the link in a read-only, pre-selected field. Draft, On hold, Filled, Closed, and Open-but-offline roles show neither. The old "View public page" item leaves the Role menu (it is replaced). | Brief. The rule matches what is actually public, so staff never share a dead link. |
| D13 | The careers h1 becomes **"Join our team"** in the brand headline (uppercase by CSS, so the accessible name stays sentence case). The job page h1 stays the job title in the brand headline. The top bar says "Careers" instead of "Jobs". | DESIGN.md keeps `.brand-headline` on jobs page titles only. "Jobs" alone is a weak welcome. |
| D14 | Our own wording throughout; no BambooHR names, logos, colours or phrases. | Brief. |

## The careers list (`/jobs`)

Order, top to bottom:

1. **Skip link** "Skip to main content" (first focusable element, visible on focus) → `#main`.
2. **Top bar** (`header`, white, hairline): shield mark (28px) + "Christ Community Church" linking to `/jobs`; "Careers" on the right in muted 13px 600. Content width 960px, 32px side padding (16px on phones).
3. **Hero** (inside `main`): eyebrow "Christ Community Church" (13px 600 `--accent-soft-text`), h1 "Join our team" (`.brand-headline`), one welcome line (16px, max 600px): "Every role here helps our church family love God and serve our neighbours. Find a position below; applying takes about 15 minutes and works on your phone."
4. **Open positions card** (`section` labelled by its h2):
   - Header: h2 "Open positions" + count pill (`--accent-soft`, tabular).
   - Filters (D4–D6): a `form role="search"` named "Filter positions" with labelled native selects "Department", "Location", "Employment type" (first option "All departments" / "All locations" / "All types"), and a ghost "Clear filters" button shown only when a filter is set.
   - Status line `role="status"`: "Showing all 6 positions" / "Showing 2 of 6 positions".
   - Groups: one `section` per department, h3 "Worship and Arts (2)" on `--surface-subtle`. Rows: title (15px 600 `--accent`), Location (`MapPin`) and Type (`Clock`) in muted 14px, `ChevronRight` in `--text-faint`. Laptop: title / location / type / chevron columns. Phone: title, then location and type on one wrapping line. A missing location or type is simply left out (no "—").
   - No department on any role: no group headings, one list.
5. **Footer** (`footer`): "Christ Community Church · Careers", 13px muted.

**Empty states.** Nothing open: inside the card, `BriefcaseBusiness` icon, "No positions are open right now." and muted "New roles are posted here first. Please check back soon." (filters hidden, count 0). Filters match nothing: "No positions match these filters." with a secondary "Clear filters" button.

## The job page (`/jobs/[roleId]`)

1. Skip link, top bar, footer as on the list.
2. "All jobs" back link (`ChevronLeft`, `--accent` 600, 44px tall) → `/jobs`.
3. Department eyebrow (when set), h1 job title (`.brand-headline`), meta line (Location, Type, with icons; each only when set).
4. Phone: full-width primary "Apply for this job" (44px).
5. Content column (cards, 16px apart):
   - **About this role** (h2): the public description, line breaks kept.
   - **How it works** (h2): today's content unchanged (`HIRING_PROCESS` summary, "See all steps" disclosure with the role's own steps). The mockup's step strip is illustrative.
   - **Apply for this job** (h2, `id="apply-form"`): the existing form, unchanged fields and behaviour, plus the error summary (D10). "Fields marked * are required." under the heading.
6. Laptop aside (`aside` labelled "Job summary", sticky at 24px): primary "Apply for this job", then a `dl` of Department, Location, Type (rows only when set).
7. Phone sticky bar: label "Apply for this job"; shows once the in-page Apply button has scrolled out of view, hides while the form is in view (same observer as today).
8. Unknown, Draft, closed or offline role: today's "not taking applications" message, restyled as the list's empty card, with "See open positions" → `/jobs`.

## In the app

- **Sidebar** (`app/(staff)/sidebar.tsx`): after the nav list, a `--divider` line, then "View job listings" styled as a nav item (`ExternalLink` 18px, muted), never "active". `target="_blank" rel="noopener"`, visually hidden " (opens in a new tab)".
- **Phone user menu** (`header-menu.tsx`): a 44px menu link "View job listings" above Sign out with a divider, `min-[760px]:hidden`.
- **Roles page header** (`app/(staff)/roles/page.tsx`): secondary button "View job listings" with `ExternalLink`, before the page's primary action.
- **Role header** (`role-header.tsx`): "View posting" and "Copy link" (D12), secondary, `md` (44px on phones), wrapping under the title on phones.

## Accessibility checklist (WCAG 2.1 AA)

- Landmarks: `header`, `main#main`, `footer`; the filter form is `role="search"`; the job page aside is labelled.
- One h1 per page; h2 for sections; h3 for department groups. No skipped levels.
- Every select and input has a visible `<label for>`; the filter form has an accessible name.
- Focus: DESIGN.md `:focus-visible` ring on every control, including rows, the skip link, the disclosure summary and the copy button.
- Contrast: titles in `--accent` (5.1:1 on white), muted text `--text-muted` (5.6:1), icons only in `--text-faint`. No text in Terracotta `--brand`.
- Targets: 44px minimum on phones (rows, buttons, back link, summary).
- Live updates: filter count and "Link copied" announced politely; the error summary is `role="alert"` and takes focus.
- Reflow: no sideways scroll at 320px; text resizes to 200% without loss.
- Links that open a new tab say so to screen readers.
- `noindex` stays on every public page (INV-3).

## Data used

| Field | Source | New? |
|---|---|---|
| Title, public description, Open + takes applications | `role` | no |
| Department, location, employment type | `role.department`, `role.location`, `role.employment_type` | **yes, migration 0041** |
| How it works, role steps, form questions | as today | no |

No salary, no posted date, no "remote/hybrid" model: they are not in the data and were not asked for.
