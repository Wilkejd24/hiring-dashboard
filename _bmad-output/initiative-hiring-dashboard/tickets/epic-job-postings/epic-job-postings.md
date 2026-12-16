---
type: epic
title: "Job postings"
parent: initiative-hiring-dashboard
covers: [CAP-1, CAP-5]
okrs: []
invariants: [INV-3]
sources: [_bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/ux-job-postings/ux-job-postings.md, docs/brand/DESIGN.md]
companions: [_bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/ux-job-postings/mockups/job-postings.html, _bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/ux-job-postings/screenshots]
after: [epic-job-listings]
refined: true
risk: medium
---

# Job postings

## Description

Follow-up to [Job listings](../epic-job-listings/epic-job-listings.md). The user asked (verbatim): *"We could make it work with markdown so it's easier to format."* and, about link previews for shared postings, *"That's a great idea! You could add a preview button to the job builder as well."*

Staff format job descriptions with Markdown, using a small toolbar and a Write/Preview editor. They preview the whole listing from the job builder (role Setup) before and after it goes live. A shared posting link shows a branded card in texts, email and social posts. Search engines stay out (INV-3).

Design and decisions D1–D14: [`ux-job-postings/ux-job-postings.md`](ux-job-postings/ux-job-postings.md). Mockup: [`ux-job-postings/mockups/job-postings.html`](ux-job-postings/mockups/job-postings.html). Screenshots: [`ux-job-postings/screenshots/`](ux-job-postings/screenshots/).

## Outcome

- A description with headings, bold, lists and links renders cleanly and safely on the job page, and old plain-text descriptions look the same as before.
- From Setup's Application and Review and open steps, "Preview listing" shows the job page as applicants will see it, for draft roles too.
- Pasting a posting link into a message or social post shows the job title, details and a branded image.
- No raw HTML or unsafe link reaches the page, and nothing is indexed by search engines.

## Invariants

- **INV-3 — Hidden from outsiders (narrowed 2026-12-16):** search engines may index only `/jobs` and the pages of open, listed jobs. Every other page keeps `X-Robots-Tag: noindex, nofollow`. The hiring manager said: *"Yes we want our jobs to show up everywhere."* Stories 1 and 2 were written before this; story 3 applies it.

## Rules for every story

1. **Own files only.** A story changes only the files it lists. Changes to other files go to BMad HQ.
2. **Tokens and shared pieces** (DESIGN.md Part 2), public pages on Porcelain, and `.brand-headline` only on jobs titles.
3. **No change to intake.** Form fields, Turnstile, honeypot, rate limits, validation and the acknowledgment email stay as they are.
4. **Tests.** `npm run typecheck`, `npm run lint` and `npm test` pass; run the **full** e2e suite (`npm run e2e -- --trace off`) before merging, with `expectNoSeriousA11yIssues` (`tests/e2e/axe.ts`) on every new or changed screen.
5. **Screenshots** at 1280 and 390 wide with made-up data only.

## Stories

The stories run in order. Story 2 reuses story 1's Markdown component and plain-text helper; stories 3 and 4 change the same job page and `robots.txt` after story 2. None needs a migration. Stories 3 and 4 were added after the hiring manager said *"we want our jobs to show up everywhere"* (design notes addendum D15–D24).

| # | Story | After | Migration |
|---|---|---|---|
| 1 | [Markdown job descriptions](tickets/story-markdown-job-descriptions.md) | — | none |
| 2 | [Listing preview and link cards](tickets/story-listing-preview-and-link-cards.md) | 1 | none |
| 3 | [Jobs found by search engines](tickets/story-jobs-found-by-search-engines.md) | 2 | none |
| 4 | [Share a job everywhere](tickets/story-share-a-job-everywhere.md) | 3 | none |

## Requirements

- **E12-REQ-01** — The public description shall be Markdown. Paragraphs, line breaks, headings, bold, emphasis, lists and http(s)/mailto links are rendered; raw HTML is escaped and images, tables, code and quotes render as plain text (D1–D6).
- **E12-REQ-02** — Rendered headings shall start at h3, emphasis shall not be italic, and links shall be underlined with `rel="nofollow noopener"`.
- **E12-REQ-03** — Setup's description field shall have Write/Preview tabs, a formatting toolbar (Heading, Bold, Bulleted list, Numbered list, Link; Ctrl/Cmd+B), a cheat-sheet line, a live character count and a "Formatting help" disclosure (D7, D8).
- **E12-REQ-04** — The job page and Setup's read-only view shall render the description as Markdown.
- **E12-REQ-05** — "Preview listing" shall appear in Setup's Application and Review and open steps and open `/roles/<id>/preview` in a new tab, with the saved-changes note when the form has unsaved changes (D9).
- **E12-REQ-06** — The preview page shall render the job page for any role status, without the staff shell, with the preview banner, an inert apply form and the "When you share the link" card, for users who can open the role (D10).
- **E12-REQ-07** — `/jobs` and `/jobs/<id>` shall set title, description, Open Graph and Twitter card tags (D11).
- **E12-REQ-08** — Each listed job and the careers list shall have a 1200×630 share image; unlisted roles get the list image (D12).
- **E12-REQ-09** — `robots.txt` shall allow `/jobs` only to link-preview crawlers and keep `Disallow: /` for all others; the noindex header shall stay (D13). *Replaced by E12-REQ-10 when story 3 lands.*
- **E12-REQ-10** — Search engines shall be allowed to crawl and index `/jobs`, open listed job pages, their share images and `/sitemap.xml`. Every other path keeps `noindex, nofollow` and stays disallowed in `robots.txt` (D15, D16).
- **E12-REQ-11** — `/sitemap.xml` shall list `/jobs` and every open, listed job with `lastmod` (D17).
- **E12-REQ-12** — Each open job page shall carry valid schema.org JobPosting JSON-LD from the role and the church's details, and leave it out when the church's address is missing (D18, D19).
- **E12-REQ-13** — An unknown, draft, closed or offline job id shall return HTTP 404 with noindex and the friendly message; `/jobs` and job pages shall set a canonical URL without query strings (D20, D21).
- **E12-REQ-14** — A listed role's page shall offer "Share", using the device share sheet where available and otherwise a menu of LinkedIn, Facebook, X and Email (D22).
- **E12-REQ-15** — The public job page shall offer "Share this job", using the share sheet or else copying the link with "Link copied" (D23).
