---
id: 2
type: story
title: "Listing preview and link cards"
parent: epic-job-postings
covers: [E12-REQ-05, E12-REQ-06, E12-REQ-07, E12-REQ-08, E12-REQ-09]
okrs: []
invariants: [INV-3]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/ux-job-postings/ux-job-postings.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/ux-job-postings/mockups/job-postings.html, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: medium
---

# Listing preview and link cards

## Description

Staff open "Preview listing" from the job builder (Setup) and see the job page exactly as applicants will, drafts included. Shared posting links show a branded card with the title, details and image. Search engines stay out.

**Data:** none (no migration). **Size:** M. **After:** story 1, which provides `<JobMarkdown>` and `descriptionText`.
**Design:** [design notes](../ux-job-postings/ux-job-postings.md) D9–D13; mockup `?s=editor&dirty=1`, `?s=review`, `?s=preview`, `?s=og`, `?s=og-list`, `?s=share`; screenshots 01, 04, 06, 07, 08, 09.

## Requirements

- **Shared job body.** Move the listed-job markup of `app/(apply)/jobs/[roleId]/page.tsx` into `app/(apply)/jobs/[roleId]/job-posting.tsx` (server component taking the job and a `preview` flag). The public page and the preview page both render it. With `preview`, `ApplyForm` gets `inert` mode: no Turnstile, no network call, Submit has `aria-disabled="true"` with "Turned off in preview" beside it, and fields can still be focused. The public page's markup, test ids and behaviour stay exactly the same.
- **E12-REQ-05 — Preview buttons.** In Setup, the **Application** step (step index 1) and the **Review and open** step (step index 4) show a secondary "Preview listing" link (`ExternalLink`, `target="_blank" rel="noopener"`, hidden " (opens in a new tab)") at the top right of the step card. On phones it wraps under the title. In the Application step, when the form is dirty, the muted line "Preview shows your last saved changes." shows beside it. The form exposes its dirty state to the step frame; keep this in the files below.
- **E12-REQ-06 — Preview page.** Route `/roles/<id>/preview`, rendered **without the staff shell**, using the public look (own route group or layout, for example `app/(preview)/roles/[roleId]/preview/page.tsx` with a layout that matches the jobs layout). Access: the signed-in staff user must be able to open the role (same check as the role page, through `src/access`; signed-out users go to sign-in; others get the existing refused page). It loads the role whatever its status, through a new data-access read that returns the same shape as `getJob` (`PublicRoleDetail`), current setup version included, with no listing filter. Above the church header, a dark banner (`role="region"` labelled "Preview"): "Preview", a status chip, "Only staff can see this page. Applying is turned off.", and "Back to setup" → `/roles/<id>/setup`. Under the content, a card "When you share the link" shows the link card (image from the staff-only image route below, the title "<Title> · Christ Community Church", and the `descriptionText` excerpt), with the note "Texts, email and social posts show a card like this once the role is open." `noindex` stays.
- **E12-REQ-07 — Metadata.** `/jobs`: title "Careers · Christ Community Church" and description "Open positions at Christ Community Church." `/jobs/<id>` via `generateMetadata`: title "<Title> · Christ Community Church" and description `descriptionText(publicDescription, 160)`. Both pages set `openGraph` (`title`, `description`, `type: "website"`, `siteName: "Christ Community Church"`, `url`, image 1200×630 with alt "<Title> at Christ Community Church") and `twitter: { card: "summary_large_image" }`. Set `metadataBase` from the request origin or the existing app-URL setting. An unlisted role keeps today's generic title and the list image.
- **E12-REQ-08 — Share images.** `app/(apply)/jobs/opengraph-image.tsx` (list) and `app/(apply)/jobs/[roleId]/opengraph-image.tsx` (job) use `next/og` `ImageResponse`, 1200×630 PNG, laid out as in `?s=og` / `?s=og-list`. Shared drawing code goes in `app/(apply)/jobs/og/` (with a bold OFL sans font file committed there, for example Inter 800 or 900; `next/og` can't use system fonts). Titles over about 28 characters step down in size and wrap to at most three lines. An unlisted role id returns the list image. Add a staff-only image route `/roles/<id>/preview/share-image` (same access as the preview page) that draws the job image for any status, for the preview card. Cache public images for 10 minutes. **Before merging, check that `ImageResponse` runs on the deployed Worker (OpenNext on Cloudflare).** If it doesn't, ship one static branded PNG in `public/` for both, and tell BMad HQ.
- **E12-REQ-09 — robots.txt.** `app/robots.ts` returns: `*` → `Disallow: /`; and for the user agents `facebookexternalhit`, `Facebot`, `WhatsApp`, `LinkedInBot`, `Twitterbot`, `Slackbot-LinkExpanding`, `Discordbot`, `TelegramBot`, `SkypeUriPreview`, `MicrosoftPreview`, `Google-PageRenderer`: `Allow: /jobs`, `Disallow: /`. Leave out `Applebot` and `Googlebot`; they are also search crawlers. Keep the `X-Robots-Tag: noindex, nofollow` header in `next.config.ts` unchanged. (iMessage fetches previews from the sender's device and ignores robots.txt.)

## Invariants & Boundaries

- INV-3: no search crawler may fetch or index any page; noindex stays everywhere.
- The public job page's look, test ids and intake behaviour are unchanged; preview never creates an application, an audit "apply" event or a Turnstile token.
- No draft role title or description is reachable without a staff session (public image and metadata routes treat unlisted roles as unknown).

### Files this story owns

- `app/(apply)/jobs/[roleId]/page.tsx`, `app/(apply)/jobs/[roleId]/job-posting.tsx` (new), `app/(apply)/jobs/[roleId]/apply-form.tsx` (inert mode only)
- `app/(apply)/jobs/page.tsx` (metadata only), `app/(apply)/jobs/opengraph-image.tsx` (new), `app/(apply)/jobs/[roleId]/opengraph-image.tsx` (new), `app/(apply)/jobs/og/**` (new, includes the font file)
- `app/(preview)/**` (new: preview layout, page and share-image route) or an equivalent route group
- `app/robots.ts`
- `src/access/public.ts` or `src/access/roles.ts` (the staff preview read), `src/hiring/intake.ts` (shared detail builder, if needed)
- `app/(staff)/roles/[roleId]/setup/page.tsx` (Preview listing in steps 1 and 4), `app/(staff)/roles/[roleId]/setup/setup-steps.tsx` and `app/(staff)/roles/[roleId]/setup/online-applications-form.tsx` (dirty-state hook only)
- `tests/e2e/listing-preview.spec.ts` (new), `tests/integration/listing-preview.test.ts` (new)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E12-REQ-05 | Draft role, Setup Application and Review steps | "Preview listing" href `/roles/<id>/preview`, new tab; dirty form shows the saved-changes line | e2e |
| E12-REQ-06 draft | Hiring manager opens the preview of a Draft role | Banner with "Draft", job page body, Markdown rendered, Submit `aria-disabled`, no request on click, share card shown, no sidebar | e2e |
| E12-REQ-06 access | Signed out; a user without access to the role | Sign-in; refused page | e2e + integration |
| E12-REQ-06 no write | Click Submit in preview | No application row, no intake attempt row | integration |
| E12-REQ-07 | Listed role page HTML | `<title>` "<Title> · Christ Community Church", `og:title`, `og:description` (≤160, no Markdown), `og:image`, `twitter:card` | e2e (read head) |
| E12-REQ-07 unlisted | Draft role id at `/jobs/<id>` | Generic title; no draft title in the HTML | e2e |
| E12-REQ-08 | `GET /jobs/<id>/opengraph-image` for listed and draft ids | 200 image/png 1200×630; draft returns the list image (same bytes as `/jobs/opengraph-image`) | integration / e2e |
| E12-REQ-09 | `GET /robots.txt` | `User-agent: *` + `Disallow: /`; preview bots `Allow: /jobs`; no search bot allowed | unit |
| INV-3 | Any page | `x-robots-tag: noindex, nofollow` (existing check) | e2e |
| axe | Preview page and Setup steps 1 and 4, 1280 and 390 | No serious or critical issues | e2e |
| Worker | Preview deploy | Share image renders on the deployed Worker (or the static fallback is shipped and HQ told) | person, on the preview |
| All | typecheck, lint, `npm test`, full `npm run e2e -- --trace off` | Pass | CI + local |
| Look | 1280 and 390, made-up data | Matches screenshots 04, 06, 07, 08 | screenshot in PR |

### Person check on the preview deploy

Paste a listed job's link into a message to yourself (iMessage or WhatsApp) and into a LinkedIn or Facebook post draft. The card shows the title, details and branded image.
