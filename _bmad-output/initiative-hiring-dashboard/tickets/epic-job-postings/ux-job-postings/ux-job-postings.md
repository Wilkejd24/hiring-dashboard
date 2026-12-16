---
title: "Job postings: Markdown descriptions, previews and link cards — design notes"
status: "ready for build (2026-12-16)"
epic: epic-job-postings
mockup: mockups/job-postings.html
screenshots: screenshots/
---

# Job postings: design notes

What was asked (the user's words): *"We could make it work with markdown so it's easier to format."* and *"That's a great idea! You could add a preview button to the job builder as well."* That second answer replied to my proposal of link previews for shared postings. "The job builder" is the role's Setup tab.

Mockup: [`mockups/job-postings.html`](mockups/job-postings.html) (`?s=editor[&dirty=1&help=1] | editor-preview | review | job-md | preview | og | og-list | share`). Run `mockups/shots.cjs` to regenerate the screenshots in [`screenshots/`](screenshots/). All names and data are made up.

| Screen | Laptop | Phone |
|---|---|---|
| Description editor, Write | [01-editor-write-laptop](screenshots/01-editor-write-laptop.png) | [01-editor-write-phone](screenshots/01-editor-write-phone.png) |
| Description editor, Preview | [02-editor-preview-laptop](screenshots/02-editor-preview-laptop.png) | [02-editor-preview-phone](screenshots/02-editor-preview-phone.png) |
| Formatting help open | — | [03-editor-help-phone](screenshots/03-editor-help-phone.png) |
| Review and open step with Preview listing | [04-review-step-laptop](screenshots/04-review-step-laptop.png) | [04-review-step-phone](screenshots/04-review-step-phone.png) |
| Job page with Markdown | [05-job-page-markdown-laptop](screenshots/05-job-page-markdown-laptop.png) | [05-job-page-markdown-phone](screenshots/05-job-page-markdown-phone.png) |
| Staff preview of a draft | [06-staff-preview-laptop](screenshots/06-staff-preview-laptop.png) | [06-staff-preview-phone](screenshots/06-staff-preview-phone.png) |
| Share card, one job (1200×630) | [07-share-card-job](screenshots/07-share-card-job-1200x630.png) | |
| Share card, careers list | [08-share-card-list](screenshots/08-share-card-list-1200x630.png) | |
| A shared link in a message (illustration) | | [09-shared-link-phone](screenshots/09-shared-link-phone.png) |

The phone screenshots are full-page captures, so the fixed tab bar shows partway down the page. In the app it stays pinned to the bottom of the screen.

## Decisions

| # | Decision | Why |
|---|---|---|
| D1 | **The description is Markdown**, stored in the same `role.public_description` column. **No migration.** The 5,000-character limit counts the Markdown source. | Asked for. Today's plain-text descriptions render the same, because single line breaks are kept (D3). |
| D2 | **Supported:** paragraphs, line breaks, headings, **bold**, emphasis, bulleted and numbered lists (one level of nesting), links (`[text](https://…)` and bare `https://` URLs), and `mailto:` links. **Not shown:** raw HTML (escaped as text), images, tables, code blocks and quotes. These render as plain paragraphs, and nothing is dropped silently. | It covers what a job ad needs. It is safe by construction: no HTML passes through, so there is no `dangerouslySetInnerHTML`. |
| D3 | A single line break stays a line break (`remark-breaks`). | Staff type line by line. Old descriptions keep their look. |
| D4 | **Heading levels follow the page.** The page has h1 (job title) and h2 ("About this role"), so `#` and `##` render as **h3** and `###` or deeper as **h4**. | One h1 and no skipped heading levels (WCAG 1.3.1). |
| D5 | Emphasis (`*text*`) renders as `<em>` in 600 weight, not italic. | DESIGN.md: no italic. The emphasis meaning is kept for screen readers. |
| D6 | Links in the description are underlined `--accent` 600 and open in the same tab. Only `http:`, `https:` and `mailto:` links are allowed; anything else renders as plain text. Links get `rel="nofollow noopener"`. | Links must not rely on colour alone (WCAG 1.4.1). This also blocks `javascript:` links. |
| D7 | **The editor** is a labelled textarea with **Write / Preview** tabs (ARIA tablist) and a toolbar in Write: Heading, Bold, Bulleted list, Numbered list, Link. Each button inserts or wraps Markdown at the cursor. Bold also has Ctrl/Cmd+B. Each icon-only button has an `aria-label` and tooltip. Under the editor: a one-line cheat sheet, a live character count ("612 / 5,000"), and a "Formatting help" disclosure. | Staff aren't Markdown experts. The toolbar teaches the syntax, and Preview shows the result before saving. |
| D8 | The editor uses the **system sans** font, 14px on laptops and 16px on phones, not monospace. Toolbar buttons are 32px on laptops and 44px on phones. | It reads like normal writing, and iOS won't zoom. |
| D9 | **"Preview listing"** is a secondary button (`ExternalLink` icon) at the top right of Setup's **Application** step and **Review and open** step. It opens `/roles/<id>/preview` in a new tab. When the Application form has unsaved changes, a muted line beside it says "Preview shows your last saved changes." The Write/Preview tab covers unsaved text. | Asked for. Review and open is where staff decide to publish, so they should see the listing there. |
| D10 | **The staff preview page** renders the job page exactly as `/jobs/<id>` would (the same component), for any role status, Draft included. It adds a dark banner at the top: "**Preview** [status chip] Only staff can see this page. Applying is turned off." with "Back to setup". The apply form shows but is inert: Submit is `aria-disabled` with "Turned off in preview", there is no Turnstile, and nothing posts. At the bottom, a card "When you share the link" shows the link card. It needs the same access as opening the role, and it stays `noindex`. | Staff see what applicants will see before the role opens. |
| D11 | **Link previews.** `/jobs` and `/jobs/<id>` set a page `<title>` ("Worship Director · Christ Community Church"), a description (the first 160 characters of the description as plain text, with Markdown removed), Open Graph tags (`og:title`, `og:description`, `og:type=website`, `og:site_name`, `og:url`, `og:image` 1200×630) and `twitter:card=summary_large_image`. | Asked for. A shared posting shows a branded card instead of a bare URL. |
| D12 | **The share image** is generated per job (1200×630, PNG): Porcelain background, shield mark with "Christ Community Church · Careers", the job title in the uppercase brand headline, "Department · Location · Type" in muted text, an "Apply now" pill in `--accent`, and a Terracotta band along the bottom. The list image says "Join our team", "N open positions" and "See open positions". An unknown, draft or offline role gets the **generic list image**, so no draft title ever leaks. Long titles shrink to fit in at most three lines. | Same brand as the page. Readable as a thumbnail. |
| D13 | **Search engines stay out (INV-3), and link previews work.** `robots.txt` keeps `Disallow: /` for everyone. It adds `Allow: /jobs` only for the link-preview crawlers of the common apps (Facebook and WhatsApp, LinkedIn, X/Twitter, Slack, Discord, Apple iMessage, Microsoft Teams and Skype, Google Chat). The `X-Robots-Tag: noindex, nofollow` header stays on every page. | Without this, LinkedIn and others respect `Disallow: /` and show no card. Search crawlers are still disallowed, and noindex still applies. |
| D14 | **Our own wording.** No copying of other products. | — |

## The description editor (Setup → Application)

Top to bottom: step title "Application" with **Preview listing** on the right; "Take applications online"; the Job listing fields (epic 11); then:

- Label "Public description" (`<label for>` on the textarea).
- Editor box (`--radius`, `--border`): a tab row (Write | Preview, `--surface-subtle`, active tab underlined in `--brand`), then the toolbar on the right in Write; the textarea (at least 12 rows, grows with content up to 24 rows); a footer line with the cheat sheet left and "612 / 5,000" right (`aria-live="polite"` only when within 200 characters of the limit).
- The Preview tab renders the current unsaved text with the same component as the public page.
- "Formatting help" (`<details>`): one line per syntax and "Pictures, tables and HTML are not shown."
- Errors: unchanged (`FieldError`, `aria-describedby`). The hint becomes "Markdown formatting is supported. Anyone can read this on the jobs page."
- The read-only view (staff without `role.manage`) renders the Markdown.

**Toolbar behaviour:** Heading inserts `## ` at the start of the line. Bold wraps the selection in `**`, or inserts `**bold text**` with "bold text" selected. Bulleted and numbered lists prefix each selected line. Link wraps the selection as `[selection](https://)` and selects `https://`. Every action is one undoable change: the builder inserts with `document.execCommand("insertText")` or `setRangeText` and fires `input`, so native undo and the unsaved-changes guard keep working.

## The public job page

Only the description changes: it renders through the shared Markdown component inside "About this role" (`data-testid="job-description"` kept). The careers list shows no excerpt, so it is unchanged.

## Accessibility

- Tabs: `role="tablist"`/`tab`/`tabpanel`, arrow keys switch tabs, and `aria-selected` is set. The textarea keeps its label in both tabs; the Preview panel is labelled "Preview of public description".
- Toolbar: `role="toolbar"` with `aria-label="Formatting"`, arrow keys move between buttons (roving tabindex), and focus returns to the textarea after each action.
- The rendered Markdown follows the heading rule (D4), underlined links (D6), and lists as real `ul`/`ol`.
- Preview page: the banner is a labelled region before the church header. The skip link still comes first. The disabled Submit has `aria-disabled` and explains why.
- Share images are decorative to pages. `og:image:alt` reads "Worship Director at Christ Community Church".

## Data

No new fields. `PublicRole.publicDescription` is now Markdown. A pure helper, `descriptionText(markdown, max)`, returns plain text for meta descriptions and the share card.

---

# Addendum: found by search engines and shared everywhere (stories 3 and 4)

The user said (verbatim): *"Yes we want our jobs to show up everywhere."* This answered my question about whether jobs should appear in Google's job search.

| Screen | Laptop | Phone |
|---|---|---|
| Role page Share menu | [10-staff-share-menu-laptop](screenshots/10-staff-share-menu-laptop.png) | — (opens the phone's share sheet) |
| Public "Share this job" | [11-public-share-laptop](screenshots/11-public-share-laptop.png) | [11-public-share-phone](screenshots/11-public-share-phone.png) |

## Decisions

| # | Decision | Why |
|---|---|---|
| D15 | **INV-3 is narrowed, not dropped.** Search engines may index **only** `/jobs` and the page of each open, listed job (plus their share images and `/sitemap.xml`). Everything else keeps `X-Robots-Tag: noindex, nofollow`: applicant pages (`/my`), the staff app, committee review links, the staff preview, sign-in, file links and APIs. The INV-3 text in the initiative and PRD is updated in this PR. | "Show up everywhere" is about the jobs. Applicants' and committee pages must stay private. |
| D16 | `robots.txt`: `User-agent: *`, `Allow: /jobs`, `Allow: /sitemap.xml`, `Disallow: /`, and `Sitemap: <origin>/sitemap.xml`. This replaces the preview-bot list from story 2. | One rule for every crawler, including job boards that crawl career sites. |
| D17 | **`/sitemap.xml`** lists `/jobs` and every open, listed job, with `lastmod` = the role's last update. | Search engines find new jobs quickly, and closed jobs drop out. |
| D18 | **Google for Jobs structured data.** Each open job page has one `application/ld+json` **JobPosting** with `title`, `description` (the Markdown rendered to the same allowlisted HTML), `datePosted` (when the role was opened), `employmentType` (FULL_TIME, PART_TIME, CONTRACTOR, TEMPORARY, INTERN), `hiringOrganization` (church name, website, logo), `jobLocation` (the church's address), `directApply: true` and `identifier`. A location of exactly "Remote" (case-insensitive) uses `jobLocationType: TELECOMMUTE` with `applicantLocationRequirements` = the church's country. If the church's address isn't set, the JobPosting is left out (the page still works). | This is what puts jobs in Google's job search and other job-board crawlers. It uses only data we have, plus the church's own details. |
| D19 | **Church details** live in one file, `src/core/church.ts`, not in a Settings screen: Christ Community Church - RCA, https://www.ccconbell.com, 13400 Bell Road, Lemont, IL 60439, US. The hiring manager gave these and confirmed one address covers every job. The logo is a square PNG of the shield mark (at least 512px) in `public/`. | They rarely change, and a Settings screen would be more than this needs. |
| D20 | **Closed jobs disappear cleanly.** An unknown, draft, closed or offline job id returns **HTTP 404** with `noindex`, keeping today's friendly "not taking applications" content and "See open positions". Today it returns 200. | Search engines drop filled jobs, and nobody applies to a dead posting from search. |
| D21 | `/jobs` and each job page set a **canonical URL** without query strings, so filtered links like `?department=…` don't show up as duplicates. | Clean search results. |
| D22 | **Sharing from the app:** next to "Copy link" on a listed role, a **"Share"** button. On phones (where `navigator.share` exists) it opens the phone's own share sheet (Messages, WhatsApp, Facebook, LinkedIn, email…). On laptops it opens a menu: LinkedIn, Facebook, X (each opens that site's share page in a new tab) and Email (`mailto:` with the title and link). "Copy link" stays as it is. | "Everywhere" in practice means where the church's people are. The phone share sheet covers every app without extra work. |
| D23 | **Sharing from the job page:** applicants and members see a secondary **"Share this job"** under "Apply for this job" (on phones under the title, on laptops in the summary card). It uses the phone share sheet, and elsewhere copies the link and shows "Link copied". | Church jobs travel by word of mouth. |
| D24 | **Not built:** paid job-board posting and job-board feeds. Google's job search and job boards that crawl career sites read D18. LinkedIn's free job posts are made by hand on LinkedIn using the copied link. | Volume is low (2–3 hires a year). The BambooHR research already ruled out paid boards. |
