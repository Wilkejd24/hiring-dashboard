---
title: "Research: website and job boards"
type: research
author: Mary (analyst), for John (PM)
date: 2026-12-16
for: epic-website-and-job-boards (Epic 13)
---

# Research: website and job boards (2026-12-16)

Facts change. Every claim has a source, and the source was read on 2026-12-16. Items marked **Not verified** need a person to check them.

## 1. The Church Co (the church's website builder)

- **There is an HTML Embed block.** In Pages, open the Visual Editor, add a "New Page Builder Block" and choose "HTML Embed". It has a Code tab where you paste HTML, and a Settings tab for a CSS class. Site-wide CSS goes in Design & Themes > Additional CSS. Source: Display.Church's install guide for The Church Co, <https://help.display.church/en/articles/6690434-the-church-co-embedding-your-view>. This is a third-party article and it is undated.
- **The theme narrows and restyles embedded content**, so CSS overrides may be needed. Same source.
- **The "Embeds Plan" is a different thing.** It puts The Church Co's features onto someone else's website. It is not a way to embed our page in theirs. Source: <https://help.thechurchco.com/en/articles/3854296-using-the-church-co-embeds-plan>. The Church Co's help site returned 403 to our fetcher, so this was read from search snippets only.
- **Not verified:**
  - whether `<iframe>` and `<script>` survive in the HTML Embed block. Display.Church's snippet is a script, which suggests scripts work.
  - whether there is a site-wide header code setting.
  - whether a plan tier gates the block.
- **A link always works.** A menu item or button that links to the careers page needs no special feature.

**Implication:** lead with a link and a button. Offer an iframe embed as an extra. It is an iframe rather than a script, so no code from us runs on the church's site. A person tests it on the real site.

## 2. Google for Jobs (JobPosting structured data)

Source: <https://developers.google.com/search/docs/appearance/structured-data/job-posting>, unless noted.

- **Required:** `title`, `description` (HTML), `datePosted`, `hiringOrganization`, `jobLocation`. A fully remote job may leave out `jobLocation` if it gives `applicantLocationRequirements`.
- **Recommended:** `validThrough`, `employmentType`, `baseSalary`, `directApply`, `identifier`, `jobLocationType`, `applicantLocationRequirements`.
  - `baseSalary` is the employer's actual pay, with `unitText` set to HOUR, DAY, WEEK, MONTH or YEAR.
- **Expiry:**
  - Give `validThrough` when the job has an end date, and leave it out when it has none.
  - Take a filled job down by any one of: setting `validThrough` to a past date, returning 404 or 410, or removing the markup.
  - noindex is not one of the listed ways.
- **Indexing API:** Google recommends it for job pages. It is free and the quota is 200 publishes a day, but it needs a Google Cloud service account and approval through a form. Sources: <https://developers.google.com/search/apis/indexing-api/v3/quota-pricing>, <https://developers.google.com/search/apis/indexing-api/v3/using-api>.
- **Sitemap:** still recommended, with canonical job URLs and an accurate `lastmod`.
- **JobPosting was not retired.** Google's 2025 cleanup retired other structured-data types (including Estimated Salary), but not JobPosting. Sources: <https://developers.google.com/search/blog/2025/06/simplifying-search-results>, <https://developers.google.com/search/blog/2025/11/update-on-our-efforts>.

**What Epic 12 story 3 already does:** JSON-LD with the required fields, `employmentType`, `directApply` and `identifier`; a sitemap; robots rules; and a 404 for closed jobs.
**What is still missing:** `validThrough` (the role has no end date) and `baseSalary` (the role has no pay field). Epic 13 story 3 adds both.

## 3. Indeed

- **Free direct posts:** up to **3 free jobs per calendar month**, each live **up to 30 days**, in the US, CA, GB, DE and NL. Free posts sink in results as newer jobs arrive. Sources: <https://www.indeed.com/hire/faq>, <https://indeed.com/hire/post-job>.
- **Single-source XML feeds lost free visibility on 2026-03-31.** Jobs sent that way now show only when sponsored. Sources: <https://uk.indeed.com/help/employers/articles/single-source-feed-policy-effective-march-31-2026>, <https://www.hrdive.com/news/visibility-ends-for-certain-free-single-source-xml-feeds-on-indeed/816209/>.
- **Indeed still scrapes public career sites.** HR Dive quotes an Indeed spokesperson saying so. How reliably it reaches a small site is not documented.
- **Job Sync XML and Indeed Apply are for ATS partners only.** Source: <https://docs.indeed.com/job-sync-xml/xml-feed>.

**Implication:** don't build an Indeed XML feed. The free routes are a crawlable careers page (Epic 12) and up to 3 posts a month made by hand, which the copy-and-post kit speeds up.

## 4. LinkedIn

- **Free job posts:** one active at a time, plus a "limited number" per 30 days. They lose visibility over time, and the same title can't be reposted free within 7 days. Source: <https://www.linkedin.com/help/linkedin/answer/a517777>.
  - LinkedIn's pages disagree on how long a free post lasts: one says up to 14 days, another up to 30. Source: <https://business.linkedin.com/talent-solutions/post-jobs/welcome>.
- **Basic Jobs (formerly Limited Listings):** free jobs that LinkedIn ingests from ATS partners, job-board partners or career sites. Ingestion is not guaranteed, and feeds are set up by partners. Job Wrapping needs paid Job Slots. Source: <https://learn.microsoft.com/en-us/linkedin/talent/job-postings/xml-feeds-faq> (updated 2026-11-28).
- **An employee can claim an ingested job and manage it free.** Source: <https://www.linkedin.com/help/linkedin/answer/128249>.

**Implication:** no LinkedIn feed. The kit gives a copy-ready post and the link to LinkedIn's post-a-job page, plus Epic 12's Share to LinkedIn.

## 5. Church job boards

None of these boards mentions XML feeds, ATS import or an API, so treat them all as **manual only**.

| Board | Cost (2026-12) | Post page | Source |
|---|---|---|---|
| ChurchStaffing.com | $269 for 1 month, $419 for 2, $579 for 3 | <https://help.churchstaffing.com/support/solutions/articles/19792-how-do-i-post-a-job-> | <https://www.churchstaffing.com/employers/pricing> |
| MinistryJobs.com | $199 for 30 days, $299 for 60, $349 for 90 | <https://ministryjobs.com/post-a-job/> | <https://ministryjobs.com/pricing/> |
| ChurchJobs.net | $199 to $349 (its pages disagree) | <https://www.churchjobs.net/employers/post-church-job-opening/> | same |
| ChurchJobFinder (powers ChurchLeaders jobs) | about $219 (a third-party figure, not verified); volunteer posts free | <https://churchjobfinder.com> | <https://churchleaders.com/church-jobs> |
| Church Jobs Cafe | basic post free, featured post $99 | (board site) | <https://www.betterteam.com/church-jobs-cafe> |
| Vanderbloemen | **no self-serve posting**: it lists only its own paid executive searches | — | <https://vanderbloemen.com/jobs> |

**Implication:**
- The boards go into the kit as links to their post pages, with costs shown, because a person posts on each by hand.
- Vanderbloemen goes into the kit only as a note: "Search firm: contact them for a paid search."
- Board URLs and prices change, so they live in one code file that is easy to edit.

## 6. Source tracking

- Google for Jobs sends applicants on with `utm_source=google_jobs_apply` (and `utm_campaign` and `utm_medium`) on the apply link. This is widely reported by ATS vendors but **not verified** in Google's own docs. The story falls back to the referrer.
- Boards differ in what they pass on. A link we hand out ourselves, with `?source=<board>`, is the dependable way to know where an applicant came from.
- The app already has `application.source` (free text, up to 80 characters, editable by staff), so **source tracking needs no migration**.

## Decisions taken from this research (John, 2026-12-16)

| # | Decision | Why |
|---|---|---|
| R1 | **No XML job feed.** | Indeed's single-source feeds lost free visibility on 2026-03-31. LinkedIn's feeds are set up by partners. No church board takes a feed. |
| R2 | **No Google Indexing API.** | Volume is 2–3 hires a year, and the sitemap from Epic 12 is enough. It would need a Google Cloud service account and approval. Revisit if Google takes more than a week to show a job. |
| R3 | **Link first, iframe second, no script** for The Church Co. | A link always works. An iframe runs none of our code on their site. Whether scripts are allowed is not verified. |
| R4 | **Copy-and-post kit, not integrations,** for Indeed, LinkedIn and the church boards. | Every one of them is manual for a small employer. |
| R5 | **Add an "Apply by" date and a pay range** to the listing. | These are Google's two recommended fields that are still missing (`validThrough`, `baseSalary`). |

## 7. Free places to post, and a recheck of the list (2026-12-22)

Every source below was read on 2026-12-22 from the organisation's own site. No account was created and no form was sent.

### Added to the kit

| Board | Free? | Takes church jobs? | Post page | Not confirmed | Source |
|---|---|---|---|---|---|
| Illinois JobLink (state board) | "Create, edit, and manage an unlimited number of job postings for free." FAQ: "this site is absolutely free." | Open to employers in general; churches are not named. | <https://illinoisjoblink.illinois.gov/employer> | How long a post stays up. The FAQ asks for a FEIN and the state unemployment account number; the employer policy lets an employer without the state number post a job before approval. | <https://illinoisjoblink.illinois.gov/employer>, <https://ijl.illinois.gov/faq>, <https://ijl.illinois.gov/employer_policy> |
| ChurchPosting | "Post a church job with a free account." | Yes, church jobs only. | <https://churchposting.com/jobs/post/> | How long a post stays up; whether featuring a post ever costs money. A young, small site: its reach is unknown. | <https://churchposting.com/jobs/post/>, <https://churchposting.com/jobs/> |

### Looked at and not added

| Candidate | Why not | Source |
|---|---|---|
| Calvin Theological Seminary | Takes church jobs for three months by web form, but **no page says it is free**. Worth one email. | <https://calvinseminary.edu/church-resources/post-job/> |
| Handshake | "Post your job for free", but nothing about churches, and it is for students and recent graduates. | <https://joinhandshake.com/employers/create-a-job/> |
| Western Theological Seminary | Has a Ministry Job Board (per search results); the site would not serve its page, so cost is unknown. | <https://www.westernsem.edu/about/employment/> |
| Wheaton College | Uses Handshake (per search results); its pages refused the fetch. | <https://www.wheaton.edu/life-at-wheaton/cvc/for-employers/> |
| Moody Bible Institute | Its CareerFinder job board could not be read; cost unknown. | <https://www.moody.edu/alumni/services/> |
| Trinity Christian College | The college announced it ends academic operations after 2025–26. | <https://www.trnty.edu/> |
| Judson University, Northern Seminary | Sites could not be reached. | — |
| Olivet Nazarene, Hope College | Their job pages are for working there, not for outside employers. | <https://www.olivet.edu/about/employment/>, <https://hope.edu/jobs/> |

The RCA's own job board was not considered: the hiring manager declined a denomination board on 2026-12-16 (E13-Q1).

### Rechecked

| Board | Result | Source |
|---|---|---|
| Indeed | Unchanged: 3 free jobs a month, up to 30 days. | <https://www.indeed.com/hire/faq> |
| LinkedIn | 1 free job, 14 days. Link now goes straight to the post page its own site uses. | <https://www.linkedin.com/help/linkedin/answer/a517777>, <https://business.linkedin.com/talent-solutions/post-jobs/welcome> |
| ChurchStaffing | $269 a month, unchanged. The help article returned 503, so the link is now the "Post a Job" page linked from pricing (not opened). | <https://www.churchstaffing.com/employers/pricing> |
| MinistryJobs | Post page loads. **Price not confirmed today**; kept from 2026-12-16. | <https://ministryjobs.com/post-a-job/> |
| ChurchJobs.net | **Not confirmed**: the site refused the fetch (403). Kept from 2026-12-16. | <https://www.churchjobs.net/employers/post-church-job-opening/> |
| ChurchJobFinder | Corrected: $219 buys 60 days (was 30), and the post page is now a direct link. | <https://churchjobfinder.com/employers> |
| Church Jobs Cafe | Post page confirmed: free "Basic Package", 30 days. Its pages disagree on the cap (unlimited, or 10 jobs). | <https://www.churchjobscafe.com/dashboard/post-a-job/>, <https://www.churchjobscafe.com/pricing/> |
