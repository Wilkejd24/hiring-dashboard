---
id: 2
type: story
title: "Website kit for The Church Co"
parent: epic-website-and-job-boards
covers: [E13-REQ-01, E13-REQ-10, E13-REQ-11, E13-REQ-12, E13-REQ-13]
okrs: []
invariants: [INV-3]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/epic-website-and-job-boards.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/research-website-and-job-boards.md, docs/brand/DESIGN.md]
after: [1]
refined: false
hitl: true
risk: medium
---

# Website kit for The Church Co

## Description

The church website (on The Church Co) can link to the careers page, show a styled button, or show the open jobs inside a page. The hiring manager copies each piece from a new **Website** tab in Settings. The embedded list is the only page any site may frame; every other page now refuses to be framed.

**Data:** none. **Size:** S. **After:** story 1 (the embed's links carry `?source=website`, which story 1 records).
**Design:** no UX companion for this epic. Follow [DESIGN.md](../../../../../docs/brand/DESIGN.md) Part 2 and the existing Settings tabs and careers list. The research is in [research notes](../research-website-and-job-boards.md) section 1.
**Person:** pastes the link and/or embed into The Church Co and checks the iframe shows (see Person check).

## Requirements

- **E13-REQ-10 — The embedded job list.**
  - New route group `app/(embed)/` with a bare layout (no church header, no footer, no skip link to a missing `main`) and the page `app/(embed)/embed/jobs/page.tsx`.
  - It lists open, listed roles through `listJobs()` in `src/access/public.ts`, so it follows the same listing rule as `/jobs` (story 3's apply-by date included, once it lands).
  - Each row shows title, department, location and type, in the careers list's style, compact. Porcelain background (`--ccc-porcelain` `#F7F2EB`).
  - Under the list, a "See all open positions" link to `/jobs`.
  - With no listed roles, it shows "No open positions right now" and the same link.
  - An optional `department` query value keeps only roles whose department matches it exactly (case-insensitive). An unknown department shows the empty state.
  - Every link opens in a new tab (`target="_blank" rel="noopener"`, hidden " (opens in a new tab)") and carries `?source=website`.
  - E13-REQ-01 (embed part): when `/embed/jobs` has a `source` (or `utm_source`) value, its normalized value replaces `website` on the links.
  - The page has a `<title>` and `robots: { index: false }`, and runs no script of its own that the list needs.
- **E13-REQ-11 — Framing headers.** In `next.config.ts` only:
  - `/embed/jobs` sends `Content-Security-Policy: frame-ancestors *`.
  - Every other path sends `Content-Security-Policy: frame-ancestors 'self'`.
  - The two rules never both apply to `/embed/jobs`. Use a source pattern that leaves it out of the general rule.
  - `/embed/jobs` keeps the default `X-Robots-Tag: noindex, nofollow` (it is not in Epic 12's indexable list).
  - Every other security header stays on every path. `/files/<token>` keeps its own `Content-Security-Policy: sandbox` behaviour.
  - Update the header comment in `next.config.ts` to name the framing rule (D13-5).
- **E13-REQ-12 — Settings › Website.**
  - `app/(staff)/settings/tabs.ts`: one tab, "Website" → `/settings/website`, for `role.manage`, after "Onboarding".
  - New page `app/(staff)/settings/website/page.tsx`. A user without `role.manage` gets the existing refused view, and the refusal is recorded like the other Settings pages.
  - Section "Careers page link": the absolute careers URL `<origin>/jobs?source=website` with Copy.
  - Section "Button": a snippet of one plain `<a>` with inline styles only: background `#A65A31`, white text, 8px radius, padding, 16px semibold text, no underline, text "See open positions". It links to `<origin>/jobs?source=website` and opens in a new tab.
  - Section "Embedded job list": an `<iframe>` snippet of `<origin>/embed/jobs` with `title="Open positions at Christ Community Church"`, `width="100%"`, `height="520"`, `loading="lazy"` and a 0 border.
  - A department picker (the departments of listed roles, plus "All departments") rewrites the snippet's `src` with `?department=<value>`, URL-encoded.
  - A live preview: the same iframe on the page, following the picker.
  - Section "Add it to The Church Co": numbered steps. (1) Menu link: add a menu item named "Careers" with the careers link. (2) Button or list: Pages › Visual Editor › New Page Builder Block › HTML Embed › paste the snippet in the Code tab › Save. (3) If the list does not show, use the link or button instead.
  - The origin is the app's public origin setting used by Epic 12 (`metadataBase`), never the request host.
- **E13-REQ-13 — Copy controls.**
  - Each snippet is shown in a read-only text area, labelled, selectable.
  - Each has a Copy button. On success it announces "Copied" politely and shows "Copied" for 4 seconds.
  - IF the clipboard fails, THEN the text area is selected so the person can copy by hand.

## Invariants & Boundaries

- INV-3 — hidden from outsiders: `/embed/jobs` and `/settings/website` keep `noindex`. Nothing becomes indexable.
- The embed shows only public role fields. No applicant data, no counts.
- No script for the church's site, and no script snippet in the kit (D13-1, R3). The iframe has a fixed height and scrolls inside.
- No change to `/jobs` or the job page.

### Files this story owns

- `app/(embed)/**` (new route group: bare layout and `/embed/jobs` page)
- `next.config.ts` (frame-ancestors headers only)
- `app/(staff)/settings/website/**` (new)
- `app/(staff)/settings/tabs.ts` (one tab)
- `tests/e2e/website-kit.spec.ts` (new)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E13-REQ-10 list | Two listed roles, one draft; `GET /embed/jobs` | Two rows with title, department, location, type; "See all open positions"; no church header | e2e |
| E13-REQ-10 links | Any row link | `href` ends `?source=website`; `target="_blank"` | e2e |
| E13-REQ-10 dept | `/embed/jobs?department=worship` with one Worship role | Only that row | e2e |
| E13-REQ-10 empty | No listed roles | "No open positions right now" | e2e |
| E13-REQ-01 embed | `/embed/jobs?source=newsletter` | Links carry `?source=newsletter` | e2e |
| E13-REQ-11 embed | `GET /embed/jobs` | `content-security-policy: frame-ancestors *`; `x-robots-tag: noindex, nofollow` | e2e |
| E13-REQ-11 others | `GET /jobs`, `/roles`, `/settings/website`, `/sign-in` | `content-security-policy: frame-ancestors 'self'` | e2e |
| E13-REQ-11 framed | A test page on another origin frames `/embed/jobs` and `/roles` | The list renders; `/roles` is blocked | e2e |
| E13-REQ-12 tab | Hiring manager; interviewer | Tab "Website" shown; not shown and the page refuses | e2e |
| E13-REQ-12 snippets | Pick a department | Iframe snippet `src` gains `?department=<encoded>`; preview follows | e2e |
| E13-REQ-13 | Click Copy on each snippet | Clipboard holds the exact snippet; "Copied" announced | e2e (clipboard permission) |
| axe | `/settings/website` and `/embed/jobs`, 1280 and 390 | No serious or critical issues | e2e |
| All | typecheck, lint, `npm test`, full `npm run e2e -- --trace off` | Pass | CI + local |

Verify: on the preview, open Settings › Website, copy the embed snippet, paste it into a plain HTML file served from another origin, and see the job list. A staff page framed the same way is blocked.

### Person check after deploy

1. On The Church Co, add a "Careers" menu item with the careers link (15 minutes).
2. Optionally, add an HTML Embed block on a page and paste the button or the embedded list snippet. Save and view the live page.
3. If the list does not show, use the link or button, and tell BMad HQ that the block strips iframes.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/epic-website-and-job-boards.md, sections Requirements (Story 2), Decisions (D13-5) and Person steps
- research — _bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/research-website-and-job-boards.md, section 1 The Church Co
- design — docs/brand/DESIGN.md, Contrast notes and Part 2 (Button)

## Notes

- Assumption: the button uses the app's `--accent` `#A65A31` fill, not Terracotta `#BF6F42`, because white on Terracotta fails WCAG AA (DESIGN.md contrast notes). The text "See open positions" matches the careers pages.
- Assumption: the Website tab sits after "Onboarding" in the tab order.
- Assumption: the department filter matches exactly, ignoring case. The picker only offers departments of listed roles, so a typo comes only from a hand-edited snippet.
- No UX design exists for this epic. The builder follows DESIGN.md Part 2 and the existing Settings and careers-list patterns; screenshots at 1280 and 390 go in the PR.
