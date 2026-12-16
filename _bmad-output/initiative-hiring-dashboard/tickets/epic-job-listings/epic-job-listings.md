---
type: epic
title: "Job listings"
parent: initiative-hiring-dashboard
covers: [CAP-1, CAP-5]
okrs: []
invariants: [INV-3]
sources: [_bmad-output/initiative-hiring-dashboard/tickets/epic-job-listings/ux-job-listings/ux-job-listings.md, docs/brand/DESIGN.md, _bmad-output/research-bamboohr-structure/digests/hiring-ats-r1-1.md]
companions: [_bmad-output/initiative-hiring-dashboard/tickets/epic-job-listings/ux-job-listings/mockups/job-listings.html, _bmad-output/initiative-hiring-dashboard/tickets/epic-job-listings/ux-job-listings/screenshots]
after: [epic-visual-redesign]
refined: true
risk: low
---

# Job listings

## Description

The hiring manager asked (verbatim): *"Let's work on the job listings page. First we need to make that page more accessible. There should be an easy way to view the page by clicking a button in the app. Second let's make it look nice and again follow the bamboo hr format."*

Staff get an obvious way to open the public careers page from inside the app and to share one posting. The public careers page (`/jobs` and `/jobs/[roleId]`) is rebuilt in a BambooHR-style format, in our own words and brand: a church header, an "Open positions" count, filters, positions grouped by department or ministry area, and a job page with a clear "Apply for this job". Both meet WCAG 2.1 AA.

Design and every decision: [`ux-job-listings/ux-job-listings.md`](ux-job-listings/ux-job-listings.md). Mockup: [`ux-job-listings/mockups/job-listings.html`](ux-job-listings/mockups/job-listings.html). Screenshots: [`ux-job-listings/screenshots/`](ux-job-listings/screenshots/).

## Outcome

- From any staff screen, one click opens the careers page in a new tab; from an open, listed role, one click opens or copies that role's posting.
- The careers page groups roles by department, shows location and type on each row, filters where the data supports it, and reads well on a phone.
- A role has three optional listing fields (department or ministry area, location, employment type), set in role Setup.
- axe finds no serious or critical issues on `/jobs`, a job page, the job page with form errors, the Roles page and a role page.

## Rules for every story

1. **Own files only.** A story changes only the files it lists. A change needed in another story's file goes to BMad HQ.
2. **Tokens and shared pieces.** DESIGN.md Part 2 tokens and `app/ui/` pieces; no new hex values in class names. Public pages stay on Porcelain with `.brand-headline` on the jobs titles only.
3. **No change to intake.** The apply form's fields, Turnstile, honeypot, rate limits, validation, acknowledgment email and audit stay as they are. `noindex` stays on every public page (INV-3).
4. **Tests.** `npm run typecheck`, `npm run lint` and `npm test` pass; run the **full** e2e suite (`npm run e2e -- --trace off`) before merging.
5. **Screenshots.** Each PR adds screenshots at 1280 and 390 wide with made-up data only (`_bmad-output/initiative-hiring-dashboard/ux-redesign/tools/`). No real applicant data.

## Invariants

- **INV-3 — Hidden from outsiders:** every public jobs page stays `noindex, nofollow`.

## Stories

Both stories start at once. Story 1 is small and should merge first; story 2 rebases on it before merging (it reuses story 1's axe helper). Their files do not overlap except `app/ui/icons.tsx`, where each adds only its own icons in alphabetical order.

| # | Story | After | Migration |
|---|---|---|---|
| 1 | [Open the job listings from the app](tickets/story-open-job-listings-from-the-app.md) | — | none |
| 2 | [Careers page in the BambooHR format](tickets/story-careers-page-in-the-bamboohr-format.md) | merges after 1 | **0041** `role.department`, `role.location`, `role.employment_type` |

## Requirements

- **E11-REQ-01** — The staff sidebar shall show "View job listings", opening `/jobs` in a new tab.
- **E11-REQ-02** — Below 760px the user menu shall show "View job listings", opening `/jobs` in a new tab.
- **E11-REQ-03** — The Roles page header shall show a secondary "View job listings" button, opening `/jobs` in a new tab.
- **E11-REQ-04** — A role that is Open and taking applications online shall show "View posting" (opens `/jobs/<id>` in a new tab) and "Copy link" (copies the full URL) in its header; every other role shows neither. "View public page" leaves the Role menu.
- **E11-REQ-05** — A role shall have optional Department (or ministry area), Location and Employment type, set in Setup's Application step.
- **E11-REQ-06** — `/jobs` shall show the church header, "Join our team", a welcome line, "Open positions" with a count, and the open roles grouped by department, each row showing title, location and type and linking to the job.
- **E11-REQ-07** — `/jobs` shall offer Department, Location and Employment type filters, each only when the listed roles have at least two values for it, filtering in place with a polite count and a shareable URL.
- **E11-REQ-08** — `/jobs` shall show an empty state when nothing is open and when filters match nothing.
- **E11-REQ-09** — The job page shall show "All jobs", the department, title and meta, an "Apply for this job" link to the form, the description, How it works, then the form; a summary card from 760px; a sticky Apply bar below 760px.
- **E11-REQ-10** — The apply form shall show an error summary linking to each field in error and move focus to it.
- **E11-REQ-11** — The public pages shall have a skip link, `header`/`main`/`footer` landmarks, one h1, ordered headings, labelled controls, visible focus and AA contrast.
