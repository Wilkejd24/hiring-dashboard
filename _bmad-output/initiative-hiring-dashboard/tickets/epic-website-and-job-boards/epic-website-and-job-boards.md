---
type: epic
title: "Website and job boards"
parent: initiative-hiring-dashboard
covers: [CAP-13]
okrs: []
invariants: [INV-3, INV-9]
sources: [_bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/research-website-and-job-boards.md, _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/epic-job-postings.md]
companions: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/ux-job-postings/ux-job-postings.md]
after: [epic-job-postings]
refined: true
risk: medium
---

# Website and job boards

## PRD

### Why

The hiring manager asked (verbatim): *"As we get this more fully built. A next priority would be how we connect this both to our website but also posting to job boards."*

Answers they gave on 2026-12-16 (through BMad HQ):

- The church website runs on **The Church Co** (thechurchco.com).
- **Search engines may index `/jobs` and `/jobs/[roleId]`;** everything else stays private. This is already applied to INV-3 and built by Epic 12 story 3.
- The boards that matter are **Indeed, church job boards** (ChurchStaffing, MinistryJobs, Vanderbloemen and similar), **LinkedIn and Google for Jobs**.

### Starting point (Epic 12, being built now)

Epic 12 already does the following. This epic does not repeat any of it:

- Story 3:
  - JobPosting JSON-LD on each open job page
  - `/sitemap.xml`
  - `robots.txt` allowing `/jobs`
  - a 404 for closed jobs
  - canonical URLs
  - church details in `src/core/church.ts`
- Story 4: Share buttons for LinkedIn, Facebook, X and email.

### What the research found ([research notes](research-website-and-job-boards.md))

- **The Church Co** has an **HTML Embed** block. A link or button always works. Whether iframes and scripts survive in the block is **not verified**.
- **Google for Jobs** reads Epic 12's JSON-LD. Two of the fields Google recommends are still missing: `validThrough` and `baseSalary`.
- **Indeed:**
  - Single-source XML feeds **lost free visibility on 2026-03-31**.
  - The free routes are a careers page Indeed can crawl, and **3 free posts a month** (each up to 30 days) entered by hand.
- **LinkedIn:** one free post at a time, entered by hand. Feeds go only through partners.
- **Church boards:** all take postings **by hand only**, and cost **$199–$269 per post per month**. Vanderbloemen is a search firm with no self-serve posting.

**So the epic is:** make the jobs easy to reach from the church website, fill Google's last two recommended fields, give the hiring manager a copy-and-post kit for the boards with a record of where each job is posted, and record where every applicant came from.

### Outcome

- The church website links to the careers page, and can show the open jobs inside a page.
- Posting a job to a board takes a few minutes: every field is ready to copy, and the board's post page is one click away.
- The app remembers where each job is posted and reminds the hiring manager to take posts down when the role closes.
- Every application made through the public form records where the applicant came from.
- Google shows each open job with its pay and closing date when the hiring manager has set them.

**Measures (proposed by John; not OKRs, read at each hire's close):**

- At least 90% of public applications have a known source.
- Zero job-board posts still marked live 7 days after their role is Filled or Closed.

### Scope

**In:**

- A **source** for every public application:
  - taken from `?source=` (or `utm_source`) on any jobs link, falling back to the referring site;
  - shown where `application.source` is shown today.
- **Website kit** in Settings:
  - the careers page link;
  - a styled button snippet;
  - an iframe snippet of a compact job list (`/embed/jobs`);
  - step-by-step instructions for The Church Co.
- **Apply-by date and pay range** on a role:
  - both optional;
  - shown on the job page;
  - added to the JSON-LD;
  - the job leaves the public pages after the apply-by date.
- **Post to job boards** page per role:
  - copy-ready fields for each board;
  - an apply link tagged with that board's source;
  - a link to the board's post page and its cost;
  - a "posted on / ends on / taken down" checklist;
  - Needs you items when posts should come down or are about to end.

**Cut, with reasons:**

| Cut | Why | Revisit when |
|---|---|---|
| ~~XML job feed (Indeed-style)~~ **Built 2026-12-22**: `/jobs/feed.xml` | The reason for cutting it was wrong: Indeed's single-source change does not cover homegrown systems (research section 8). Indeed must still approve it, and free placement is not confirmed. | — |
| Google Indexing API | Needs a Google Cloud service account and approval. The sitemap is enough for 2–3 hires a year (R2). | Google takes more than a week to show a job |
| A script embed for The Church Co | Not verified that the block allows it, and an iframe runs none of our code on their site (R3). | The iframe proves too limited |
| Posting to boards through their APIs | No board offers one to a small employer (R4). | — |
| Vanderbloemen as a board | It is a paid search firm and lists only its own searches. Shown in the kit as a note only. | — |
| Source report or charts | Counts per board on the board page are enough at this volume. | Hiring volume grows |
| Auto-resizing iframe | Needs a script on the church page (R3). It uses a fixed height and scrolls inside. | — |

### Requirements

**Story 1: Where applicants came from**

- **E13-REQ-01** — `/jobs`, `/jobs/<id>` and `/embed/jobs` shall accept a `source` query value, or `utm_source` when `source` is absent.
  - The value is normalized to lower case letters, digits, `-` and `_`, at most 40 characters.
  - It is kept for the browser tab (`sessionStorage`), so it survives moving from the list to a job and to the form.
- **E13-REQ-02** — When no source value is present, the app shall use the referring site when it is a known board (Indeed, LinkedIn, Google, Facebook, and the boards in the kit's list) or the church's own website (`CHURCH.website`). Otherwise there is no source.
- **E13-REQ-03** — The apply form shall send the source as a hidden field. The server shall normalize it again and map it to a label from one list in `src/hiring/sources.ts`:
  - `indeed` → "Indeed", `linkedin` → "LinkedIn", `google_jobs_apply` or `google` → "Google", `website` → "Church website", and so on;
  - an unknown value becomes "Other (<value>)";
  - the label is stored in `application.source` for public-form applications only.
- **E13-REQ-04** — Staff shall see the source where `application.source` already shows. Staff can still edit it, and a staff edit wins.
- **E13-REQ-05** — The intake form's fields, Turnstile, rate limits, acknowledgment and audit shall not change. The source alone shall never refuse an application.

**Story 2: The website kit**

- **E13-REQ-10** — `/embed/jobs` shall render a compact list of open, listed jobs:
  - each row shows title, department, location and type;
  - a "See all open positions" link;
  - an empty state "No open positions right now";
  - no church header and no page chrome;
  - Porcelain background.

  An optional `department` query value limits the list to one department. Every link opens in a new tab and carries `?source=website`.
- **E13-REQ-11** — `/embed/jobs` shall send `Content-Security-Policy: frame-ancestors *`. Every other path shall send `frame-ancestors 'self'`, closing framing of staff pages, which no header blocks today. `/embed/jobs` keeps `noindex`.
- **E13-REQ-12** — Settings shall gain a **Website** tab for users with `role.manage`. It shows:
  - the careers page URL with Copy;
  - a "Button" snippet: a plain `<a>` with inline styles in the brand colours, linking to `/jobs?source=website`;
  - an "Embedded job list" snippet: an `<iframe>` of `/embed/jobs` with a title, 100% width and 520px height, plus a department picker that rewrites the snippet;
  - a live preview of the embed;
  - numbered steps for The Church Co: add a menu link; or Pages › Visual Editor › New Page Builder Block › HTML Embed › paste › Save.
- **E13-REQ-13** — Each snippet shall have a Copy button that announces "Copied". Snippets are read-only text.

**Story 3: Apply-by date and pay**

- **E13-REQ-20** — A role shall have an optional **Apply by** date and an optional **Pay**:
  - an amount from, an optional amount to, and a unit of hour, week, month or year, in USD;
  - set in Setup's Application step next to the Epic 11 listing fields;
  - validated: amounts are positive, "to" ≥ "from", and the apply-by date is today or later when saved.
- **E13-REQ-21** — The job page and the list row shall show "Apply by <Mon D, YYYY>". The job page's meta and summary card shall show pay, for example "$18–$22 an hour" or "$52,000 a year".
- **E13-REQ-22** — A role shall be listed only while it is Open, takes applications online, and today in church time is on or before its apply-by date (or it has none). After that date:
  - the job leaves `/jobs`, `/embed/jobs` and the sitemap;
  - its page returns Epic 12's 404;
  - the intake refuses it as `not_listed`.

  The role page shows the chip "Apply-by date passed · not listed" with "Change date".
- **E13-REQ-23** — The JobPosting JSON-LD shall add:
  - `validThrough`: the end of the apply-by day in church time, as ISO 8601 with offset, when set;
  - `baseSalary`: `MonetaryAmount`, `currency: "USD"`, `QuantitativeValue` with `value` or `minValue`/`maxValue` and `unitText` HOUR, WEEK, MONTH or YEAR, when pay is set.

  Both are left out when not set.
- **E13-REQ-24** — Changing the apply-by date or pay shall be recorded in the audit like the other listing fields (INV-9).

**Story 4: Post to job boards**

*Changed 2026-12-22 (the hiring manager asked for quicker posting by hand; research section 7). Where REQ-30 to 34 below differ, this note wins:*

- *The page has one **posting kit** (title, location, job type, pay, apply by, description with one Copy for formatted and plain text), then one row per board, then **short posts** (social, email, bulletin) built in code, with source keys `social`, `email` and `bulletin`.*
- *A board row shows name, cost, one tip, status, applications, "Copy apply link" and "Open post page". Marking, editing, take down and undo are in its ⋯ menu; after "Open post page" the row also offers "Mark as posted".*
- *Free boards first (now with Illinois JobLink and ChurchPosting); paid boards under a collapsed "Paid boards". Google and the church website are one line.*
- *"Post to job boards" is first in the role's header actions, in the ⋯ menu of every open role, and offered when a role is opened.*
- *`/jobs/feed.xml` offers the listed jobs in Indeed's XML format; the Indeed row has Copy feed link. The social post's source key is `facebook`; the bulletin prints the `/jobs` address. The sign-in page links to the openings.*

- **E13-REQ-30** — The boards shall be one list in code (`src/hiring/job-boards.ts`). Each board has a key, a name, a post-page URL, a cost line, a default post length in days, and an "automatic" flag. The list:
  - Google for Jobs (automatic)
  - Church website (automatic)
  - Indeed (free, up to 3 a month, 30 days)
  - LinkedIn (free, 1 at a time)
  - ChurchStaffing ($269 a month)
  - MinistryJobs ($199 for 30 days)
  - ChurchJobs.net (from $199)
  - ChurchJobFinder / ChurchLeaders (about $219)
  - Church Jobs Cafe (basic post free)
  - Vanderbloemen, as a note only: "A search firm; contact them for a paid search."

  Prices carry "as of Dec 2026".
- **E13-REQ-31** — A listed role's header shall show **"Post to job boards"**, which opens `/roles/<id>/boards`. A role that is not listed shows the page with a note "Open the role and take applications online to post it" and every copy control turned off.
- **E13-REQ-32** — Each board row shall show:
  - name, cost line and status (Not posted, Posted <date> · ends <date>, Ended, Taken down);
  - the number of applications for this role whose source is that board.

  Expanding a manual board shows copy-ready fields, each with Copy:
  - title;
  - location;
  - employment type;
  - pay;
  - apply-by date;
  - description as plain text;
  - description as formatted text (copies `text/html` and plain text together);
  - apply link `/jobs/<id>?source=<key>`.

  It also shows "Open <board>'s post page" (new tab) and short board tips (for example Indeed: "Choose 'Apply on company site' and paste the apply link").
- **E13-REQ-33** — Automatic boards shall show how they work instead of copy fields:
  - Google: "Shows in Google's job search while the role is listed", with a "Test this job in Google" link to the Rich Results Test for the job URL.
  - Church website: a link to the Website tab.
- **E13-REQ-34** — "Mark as posted" shall record the posted date (default today) and the end date (default posted date plus the board's post length, editable, may be blank). Staff can also mark a post "Taken down", or edit or undo a mark. An "Other board" row lets staff add a board by name and URL.
- **E13-REQ-35** — Needs you shall show a **"Job posts"** section, only when it has items:
  - **Take down:** a post still marked posted while its role is not listed, for any reason: Filled, Closed, On Hold, past its apply-by date, or online applications turned off.
  - **Ending soon:** a post whose end date is within 3 days while its role is still listed.

  Each item links to the role's boards page.
- **E13-REQ-36** — Every mark, edit and undo shall be audited (INV-9). The boards page needs `role.manage`.

### Invariants

- **INV-3 (as narrowed 2026-12-16):** only `/jobs` and open listed job pages are indexable. `/embed/jobs` and `/roles/<id>/boards` keep `noindex`.
- **INV-9:** listing-field changes and board marks are audited.
- No applicant data leaves the app. The kit copies only role fields that are already public.
- No third-party script or SDK is added to any page, and nothing is posted to a board automatically.

### Stories

The stories run in this order: smallest valuable first, and the later ones use the earlier ones. Epic 12 (stories 3 and 4) must have merged first, because stories 1 and 3 edit the same job page and `job-posting-schema.ts`.

| # | Story | Size | After | Migration | Person step |
|---|---|---|---|---|---|
| 1 | [Where applicants came from](tickets/story-where-applicants-came-from.md) | S | Epic 12 | none | — |
| 2 | [Website kit for The Church Co](tickets/story-website-kit-for-the-church-co.md) | S | 1 | none | Paste the link and embed into The Church Co; check the iframe works |
| 3 | [Apply-by date and pay](tickets/story-apply-by-date-and-pay.md) | M | 1 | **0042** (role `apply_by`, `pay_min`, `pay_max`, `pay_unit`) | Rich Results Test on a live job; submit the sitemap in Search Console |
| 4 | [Post to job boards](tickets/story-post-to-job-boards.md) | M | 1, 3 | **0043** (`job_board_post`) | Free Indeed employer account and LinkedIn Company Page admin; paid boards per hire if wanted |

Stories 2 and 3 can run in parallel; their files don't overlap.

**Migrations: 2,** numbered by BMad HQ: 0042 (story 3) and 0043 (story 4).

### File ownership

| Story | Files it owns |
|---|---|
| 1 | `src/hiring/sources.ts` (new); `app/(apply)/jobs/source-capture.tsx` (new client component, mounted in `app/(apply)/jobs/layout.tsx`); `app/(apply)/jobs/[roleId]/apply-form.tsx` (hidden field only); `app/(apply)/jobs/[roleId]/apply/route.ts` and `src/access/public.ts` (pass the field through); `src/hiring/intake.ts` (store the label; replaces `source: null`); `tests/unit/sources.test.ts`, `tests/e2e/application-source.spec.ts` (new) |
| 2 | `app/(embed)/**` (new route group: `/embed/jobs` page and bare layout); `next.config.ts` (frame-ancestors headers only); `app/(staff)/settings/website/**` (new); `app/(staff)/settings/tabs.ts` (one tab); `tests/e2e/website-kit.spec.ts` (new) |
| 3 | `db/migrations/0042_role_apply_by_pay.sql` + meta; `src/hiring/schema.ts` (role columns); `src/hiring/model.ts` (`isListed` with date; pay formatting); `src/hiring/roles.ts`; `src/hiring/intake.ts` (public role fields); `src/hiring/job-posting-schema.ts` (`validThrough`, `baseSalary`); `app/(staff)/roles/actions.ts`, `app/(staff)/roles/[roleId]/setup/online-applications-form.tsx`, `setup/page.tsx` (Application step); `app/(staff)/roles/[roleId]/role-header.tsx` (passed-date chip); `app/(apply)/jobs/job-board.tsx` and `app/(apply)/jobs/[roleId]/job-posting.tsx` (apply-by and pay display); `app/sitemap.ts` (only if it doesn't already use `isListed`); tests |
| 4 | `db/migrations/0043_job_board_post.sql` + meta; `src/hiring/schema.ts` (new table only); `src/hiring/job-boards.ts`, `src/hiring/board-posts.ts`, `src/access/board-posts.ts` (new); `app/(staff)/roles/[roleId]/boards/**` (new); `app/(staff)/roles/[roleId]/posting-actions.tsx` (one button); `src/hiring/needs-you.ts` and `src/access/needs-you.ts` (job posts section); `app/(staff)/needs-you/needs-you-home.tsx` (the section); tests |

Shared-file rule: stories 1 and 3 both touch `src/hiring/intake.ts`, and stories 3 and 4 both touch `src/hiring/schema.ts`. Each changes only its own lines, and the later story rebases.

### Person steps (hiring manager or whoever runs the website)

| Step | When | Cost | Time |
|---|---|---|---|
| Add a "Careers" menu link and/or paste the button or embed into a page in The Church Co. If the iframe doesn't show, use the link (and tell HQ). | After story 2 | $0 | 15 min |
| Fill in `src/core/church.ts` (already an Epic 12 story 3 step) | Before story 3's check | $0 | 5 min |
| Google Search Console: verify the jobs domain (DNS TXT record), submit `/sitemap.xml`, run the Rich Results Test on one job | After story 3 deploys | $0 | 20 min, needs DNS access |
| Make a free Indeed employer account; confirm someone is an admin of the church's LinkedIn Company Page | Before the first post | $0 | 15 min |
| Paid church boards, by choice, per hire | Per hire | $199–$269 per board per month | 10 min per board with the kit |

### Questions answered

- **E13-Q1 (answered 2026-12-16, hiring manager: the list as is, no denomination board):** Which church boards go in the kit? The proposed list is in E13-REQ-30. Should the church's **denomination's job board** be added? The words "consistory" and "personnel committee" suggest the RCA or CRC.
  - Recommendation: keep the list, and add the denomination's board if the hiring manager names it.

### Decisions (John, 2026-12-16)

- **D13-1:** No XML feed, no Indexing API, no script embed. See the research decisions R1–R3.
- **D13-2:** The apply-by date takes the job off the public pages automatically. The role stays Open in the app, with a chip.
  - Why: Google wants expired jobs gone, and it stops people applying late. The hiring manager can extend the date in one step.
- **D13-3:** Pay is optional and is shown on the job page whenever it is entered.
  - Why: Google requires structured data to match what the page shows, and Indeed and Google rank jobs with pay higher.
  - Pay-transparency rules (for example Illinois for employers with 15 or more staff) are the church's own call; the field makes it easy.
- **D13-4:** The source is a label in the existing `application.source` column, so no migration. Share links from Epic 12 stay untagged, as Epic 12 decided.
- **D13-5:** The embed opens jobs in a new tab, which works whatever sandbox the block uses. It allows any site to frame `/embed/jobs` because that page holds only public information. Every other page gets `frame-ancestors 'self'`.
- **D13-6:** The board list and prices live in code, not in Settings. They change rarely, and a builder or HQ updates them.

### Refinement notes (Sofia, accepted by John, 2026-12-16)

The code differs from this epic in these places. The stories follow the code:

- **Tests:** they go in `tests/integration/`, because there is no `tests/unit/` and vitest runs only `tests/integration/**`. (Epic 12 story 3 names `tests/unit/job-posting-schema.test.ts`, which would never run. BMad HQ has been told.)
- **Story 1 also edits `src/hiring/intake-form.ts`:** the field names live there. The honeypot is already called `website`, so the hidden field is called `source`.
- **Story 3 also edits `src/hiring/candidates.ts`:** the public-intake check calls `isListed` on the locked role row. And because `/jobs` filters in SQL, the date rule goes in both places, with a test that they agree.
- **Story 4 also edits `role-header.tsx`, for one prop:** the boards page needs `role.manage`.
- **Source capture on `/embed/jobs` is built in story 2,** which creates that page.
- **Resolved:**
  - "Take down" covers any role that is not listed.
  - A referrer from the church's own website counts as "Church website".
  - Church Jobs Cafe shows no post-page link until a person confirms its URL.
