---
id: 4
type: story
title: "Share a job everywhere"
parent: epic-job-postings
covers: [E12-REQ-14, E12-REQ-15]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/ux-job-postings/ux-job-postings.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/ux-job-postings/mockups/job-postings.html, docs/brand/DESIGN.md]
after: [3]
refined: true
hitl: false
risk: low
---

# Share a job everywhere

## Description

Staff share a listed job to LinkedIn, Facebook, X, email or any app on their phone in one tap. Applicants and church members can share a job from its public page.

**Data:** none. **Size:** S. **After:** story 3 (same job page).
**Design:** [design notes](../ux-job-postings/ux-job-postings.md) addendum D22, D23; mockup `?s=share-staff`, `?s=share-public`; screenshots 10, 11.

## Requirements

- **E12-REQ-14 — Share on the role page.** In `posting-actions.tsx`, after "Copy link" and only for listed roles (same rule as today), add a secondary "Share" button with the `Share2` icon.
  - Where `navigator.share` exists **and** the device is touch-first (`matchMedia("(pointer: coarse)")`), it calls `navigator.share({ title: "<Title> · Christ Community Church", url })`. A cancel does nothing.
  - Otherwise it opens a menu (DESIGN.md "Menu", `aria-haspopup="menu"`, `aria-expanded`, arrow keys, Escape returns focus) with LinkedIn (`https://www.linkedin.com/sharing/share-offsite/?url=`), Facebook (`https://www.facebook.com/sharer/sharer.php?u=`) and X (`https://x.com/intent/post?url=…&text=…`). Each opens in a new tab with `rel="noopener noreferrer"` and hidden " (opens in a new tab)". After a divider comes Email (`mailto:?subject=<Title> at Christ Community Church&body=<url>`). All URL parts are encoded with `encodeURIComponent`.
- **E12-REQ-15 — Share on the job page.** New client component `app/(apply)/jobs/[roleId]/share-job.tsx`: a secondary "Share this job" (`Share2`), full width under "Apply for this job" on phones and in the summary card on laptops. It uses `navigator.share` where available; otherwise it copies the URL and shows a polite "Link copied" (`role="status"`). If the clipboard fails, it selects the URL in a small read-only field. It is not shown on the staff preview page. 44px on phones.
- **Icons:** add `Share2` to `app/ui/icons.tsx` (alphabetical). Make no other change there.

## Invariants & Boundaries

- No tracking parameters and no third-party scripts or SDKs. Share links are plain URLs.
- Listed roles only; drafts never get a share control.

### Files this story owns

- `app/(staff)/roles/[roleId]/posting-actions.tsx`
- `app/(apply)/jobs/[roleId]/share-job.tsx` (new), `app/(apply)/jobs/[roleId]/job-posting.tsx` (placement only)
- `app/ui/icons.tsx` (`Share2` only)
- `tests/e2e/share-job.spec.ts` (new)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E12-REQ-14 menu | Laptop, listed role, open Share | Menu with LinkedIn, Facebook, X, Email; hrefs carry the encoded job URL; new tab for social | e2e |
| E12-REQ-14 native | Phone context with `navigator.share` stubbed | Stub called with title and URL; no menu | e2e |
| E12-REQ-14 hidden | Draft role | No Share | e2e |
| E12-REQ-15 | Laptop without `navigator.share`, click "Share this job" | Clipboard has the job URL; "Link copied" announced | e2e (clipboard permission) |
| E12-REQ-15 preview | Staff preview page | No "Share this job" | e2e |
| keyboard | Share menu by keyboard | Arrow keys move, Enter opens, Escape closes and returns focus | e2e |
| axe | Role page with menu open; job page, 1280 and 390 | No serious or critical issues | e2e |
| All | typecheck, lint, `npm test`, full `npm run e2e -- --trace off` | Pass | CI + local |
| Look | Matches screenshots 10, 11 | — | screenshot in PR |
