---
id: 3
type: story
title: "Jobs found by search engines"
parent: epic-job-postings
covers: [E12-REQ-10, E12-REQ-11, E12-REQ-12, E12-REQ-13]
okrs: []
invariants: [INV-3]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/ux-job-postings/ux-job-postings.md, _bmad-output/initiative-hiring-dashboard/initiative-hiring-dashboard.md, docs/brand/DESIGN.md]
after: [2]
refined: true
hitl: true
risk: medium
---

# Jobs found by search engines

## Description

Open jobs show up in Google search and Google's job search, and on job boards that crawl career sites. Every other page stays hidden from search engines. The hiring manager said: *"Yes we want our jobs to show up everywhere."*

**Data:** none (no migration). **Size:** M. **After:** story 2, which owns the same job page, `robots.ts` and metadata.
**Design:** [design notes](../ux-job-postings/ux-job-postings.md) addendum D15–D21, D24. **INV-3** (narrowed): see the [initiative](../../../initiative-hiring-dashboard.md).
**Person:** runs Google's Rich Results Test on a live job page after deploy. The church's details are given below (D19).

## Requirements

- **E12-REQ-10 — Crawling and noindex.**
  - `app/robots.ts`: `User-agent: *` with `Allow: /jobs`, `Allow: /sitemap.xml` and `Disallow: /`, plus `Sitemap: <origin>/sitemap.xml`. Remove story 2's per-bot rules (they become redundant).
  - `next.config.ts`: `X-Robots-Tag: noindex, nofollow` on every path **except** `/jobs`, `/jobs/<id>` (GET pages), the jobs share-image routes and `/sitemap.xml`. Keep every other security header on every path. A listed job page sends no `noindex`.
  - `/jobs/<id>/apply`, `/roles/**`, the staff preview, `/my/**`, `/r/**`, `/sign-in`, review links, files and APIs keep `noindex, nofollow`.
- **E12-REQ-11 — Sitemap.** New `app/sitemap.ts`: `/jobs` (`lastmod` = newest listed role update) and each listed role's `/jobs/<id>` (`lastmod` = role `updatedAt`). Absolute URLs from the same origin setting as story 2's `metadataBase`. It reads through `src/access/public.ts` (listed roles only).
- **E12-REQ-12 — JobPosting JSON-LD.**
  - New `src/core/church.ts` exporting `CHURCH = { name, website, logoPath, address: { street, locality, region, postalCode, country } }` with these values, given by the hiring manager on 2026-12-16 (one address for every job):
    - `name`: "Christ Community Church - RCA"
    - `website`: "https://www.ccconbell.com" (ccconbell.com redirects there)
    - `address`: street "13400 Bell Road", locality "Lemont", region "IL", postalCode "60439", country "US"
    - `logoPath`: "/church-logo.png"
    Only the JobPosting `hiringOrganization.name` uses the legal name. Pages and share images keep "Christ Community Church".
  - New `src/hiring/job-posting-schema.ts`: `jobPostingJsonLd(job, church, origin)` returns the JobPosting object, or `null` when `church.address.street` or `country` is empty. Fields: `@context`, `@type: "JobPosting"`, `title`, `description` (the description rendered to static HTML with story 1's allowlist), `datePosted` (ISO date the role was opened, from `openedAt`), `employmentType` (full_time→FULL_TIME, part_time→PART_TIME, contract→CONTRACTOR, temporary→TEMPORARY, internship→INTERN; omitted when not set), `hiringOrganization` (`@type: Organization`, `name`, `sameAs` website, `logo` absolute URL), `jobLocation` (`@type: Place`, `address` PostalAddress from `CHURCH`), `directApply: true`, `identifier` (`@type: PropertyValue`, name = church name, value = role id), `url`. If `location` is exactly "Remote" (case-insensitive), use `jobLocationType: "TELECOMMUTE"` and `applicantLocationRequirements: { "@type": "Country", name: country }` instead of `jobLocation`.
  - The job page renders it once as `<script type="application/ld+json">`, with `JSON.stringify` output where `<` is escaped as `<`.
  - `public/church-logo.png`: the shield mark on Terracotta, square, at least 512px.
  - `PublicRole` (or the detail) gains `openedAt` and `updatedAt` as needed (`src/hiring/intake.ts`, types only).
- **E12-REQ-13 — 404 and canonical.**
  - Unknown, draft, closed or offline `/jobs/<id>` responds **404** with today's friendly content: a `not-found.tsx` in the segment, with "Join our team", the "not taking applications" message and "See open positions". It has `robots: { index: false }`.
  - `/jobs` and listed job pages set `alternates.canonical` to the path without query.
- **Docs:** INV-3 in `initiative-hiring-dashboard.md` and the PRD was already updated by the design PR. Update the INV-3 comments in `next.config.ts` and `app/robots.ts` to match.

## Invariants & Boundaries

- INV-3 (narrowed): no applicant, staff, committee, preview or file page becomes indexable, and none appears in the sitemap.
- No draft, closed or unlisted role appears in the sitemap, the JSON-LD or any indexable page.
- No change to intake, the apply form or the look of the pages.

### Files this story owns

- `app/robots.ts`, `app/sitemap.ts` (new), `next.config.ts` (headers only)
- `app/(apply)/jobs/page.tsx` and `app/(apply)/jobs/[roleId]/page.tsx` (canonical, JSON-LD, 404), `app/(apply)/jobs/[roleId]/not-found.tsx` (new)
- `src/core/church.ts` (new), `src/hiring/job-posting-schema.ts` (new), `src/hiring/intake.ts` and `src/access/public.ts` (`openedAt`/`updatedAt` pass-through)
- `public/church-logo.png` (new)
- `tests/unit/job-posting-schema.test.ts` (new), `tests/e2e/search-visibility.spec.ts` (new); update the existing `x-robots-tag` assertions in `tests/e2e/apply.spec.ts` for `/jobs` (now indexable) and keep them for `/my`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E12-REQ-10 open | `GET /jobs`, `GET /jobs/<listed id>` | No `x-robots-tag` noindex; no `robots` noindex meta | e2e |
| E12-REQ-10 private | `GET /my`, `/sign-in`, `/roles`, `/roles/<id>/preview`, a review link, `/jobs/<draft id>` | `x-robots-tag: noindex, nofollow` | e2e |
| E12-REQ-10 robots | `GET /robots.txt` | `User-agent: *`, `Allow: /jobs`, `Allow: /sitemap.xml`, `Disallow: /`, `Sitemap:` line | unit + e2e |
| E12-REQ-11 | Two listed roles, one draft | Sitemap has `/jobs` and exactly the two listed URLs | e2e |
| E12-REQ-12 | Listed role with Markdown and church details set | One valid JobPosting; `employmentType` mapped; `directApply` true; description HTML has no script and only allowlisted tags | unit + e2e |
| E12-REQ-12 remote | Location "remote" | `TELECOMMUTE` plus country, no `jobLocation` | unit |
| E12-REQ-12 missing | Church address empty | No JSON-LD; page otherwise unchanged | unit |
| E12-REQ-12 escape | Title `</script><b>` | JSON-LD stays one valid script; no HTML injection | unit |
| E12-REQ-13 | `GET /jobs/<closed id>` | 404, friendly content, noindex | e2e |
| E12-REQ-13 canonical | `/jobs?department=Operations` | `<link rel="canonical">` to `/jobs` | e2e |
| All | typecheck, lint, `npm test`, full `npm run e2e -- --trace off` | Pass | CI + local |

### Person check after deploy

1. Run Google's Rich Results Test on one live job URL: JobPosting is valid with no errors.
2. In Google Search Console (if the church has it), submit `/sitemap.xml`.
