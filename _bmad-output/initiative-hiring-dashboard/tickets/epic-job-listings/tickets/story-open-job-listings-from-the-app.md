---
id: 1
type: story
title: "Open the job listings from the app"
parent: epic-job-listings
covers: [E11-REQ-01, E11-REQ-02, E11-REQ-03, E11-REQ-04]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-job-listings/ux-job-listings/ux-job-listings.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-job-listings/ux-job-listings/mockups/job-listings.html, docs/brand/DESIGN.md]
after: []
refined: true
hitl: false
risk: low
---

# Open the job listings from the app

## Description

Staff open the public careers page from the sidebar, the phone user menu or the Roles page, and open or copy one role's posting from its page. It also adds the shared axe helper the epic's e2e checks use.

**Data:** none (no migration). **Size:** S.
**Design:** [design notes](../ux-job-listings/ux-job-listings.md) D11, D12, "In the app"; mockup `job-listings.html?s=app-sidebar`, `?s=app-role&copied=1`, `?s=app-menu`; screenshots 06, 07, 08.

## Requirements

- **E11-REQ-01 — Sidebar:** After the nav list, a `--divider` line, then a "View job listings" item styled like a nav item (`ExternalLink` icon, 18px, `--text-muted`), never shown as active. It is an `<a href="/jobs" target="_blank" rel="noopener">` with visually hidden " (opens in a new tab)". Every signed-in staff user sees it.
- **E11-REQ-02 — Phone menu:** In the user menu panel, above Sign out and a divider, a 44px "View job listings" link (same target and hidden text), hidden from 760px (`min-[760px]:hidden`). The focus trap keeps working (it is an `a[href]`).
- **E11-REQ-03 — Roles page:** A secondary button-styled link "View job listings" (`ExternalLink` 16px) in the Roles page header, before the page's primary action. Same target and hidden text. 44px on phones.
- **E11-REQ-04 — Role page:** When the role is Open **and** takes applications online (the same rule as `isListed` for `/jobs`), the role header shows, left of the Role menu:
  - "View posting": secondary link to `/jobs/<id>`, new tab, `ExternalLink` icon, hidden " (opens in a new tab)".
  - "Copy link": secondary button with the `Link` icon. It copies `${location.origin}/jobs/<id>` with `navigator.clipboard.writeText`, then reads "Copied" with a `Check` icon for 4 seconds and shows the shared saved message "Link copied" (`SavedMessage` from `app/(staff)/roles/ui.tsx`, used as is). If the clipboard call throws or is missing, a `Dialog` titled "Copy this link" shows the URL in a read-only input, selected on open, with a Close button.
  - Draft, On hold, Filled, Closed, and Open-but-not-taking-applications roles show neither.
  - Remove the "View public page" entry from the `links` array in `role-header.tsx` (it is replaced).
- **Shared axe helper:** Add `@axe-core/playwright` as a dev dependency and `tests/e2e/axe.ts` exporting `expectNoSeriousA11yIssues(page, { include?, exclude? })`, which runs `AxeBuilder` with tags `wcag2a, wcag2aa, wcag21a, wcag21aa` and fails on any violation of impact `serious` or `critical`, printing rule id, help and targets.
- **Icon:** add `ExternalLink` to `app/ui/icons.tsx` (alphabetical, after `Ellipsis`). Nothing else in that file.

## Invariants & Boundaries

- Must not change: permissions, routes, server actions, data, audit events, existing `data-testid`s.
- Must not change: the four tab-bar items (DESIGN.md "Bottom tab bar").
- Accessible names of existing controls stay as they are.

### Files this story owns

- `app/(staff)/sidebar.tsx`
- `app/(staff)/header-menu.tsx`
- `app/(staff)/roles/page.tsx` (header button only)
- `app/(staff)/roles/[roleId]/role-header.tsx`
- `app/(staff)/roles/[roleId]/posting-actions.tsx` (new, client component: View posting, Copy link, fallback dialog)
- `app/ui/icons.tsx` (add `ExternalLink` only)
- `package.json`, `package-lock.json` (`@axe-core/playwright` dev dependency only)
- `tests/e2e/axe.ts` (new)
- `tests/e2e/job-links.spec.ts` (new)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E11-REQ-01 | Hiring manager at 1280 wide | Sidebar link "View job listings (opens in a new tab)" has `href="/jobs"`, `target="_blank"`, `rel` contains `noopener` | e2e |
| E11-REQ-02 | Same user at 390 wide, opens the user menu | Menu shows the link; it is hidden at 1280 | e2e |
| E11-REQ-03 | Roles page, 1280 and 390 | "View job listings" link present, same attributes | e2e |
| E11-REQ-04 listed | Open role taking applications | "View posting" `href=/jobs/<id>`, new tab; "Copy link" with granted clipboard permission puts the full URL on the clipboard, button reads "Copied", status says "Link copied" | e2e (`context.grantPermissions(["clipboard-read","clipboard-write"])`) |
| E11-REQ-04 fallback | Clipboard API stubbed to throw | Dialog "Copy this link" with the URL in a read-only input | e2e |
| E11-REQ-04 hidden | Draft role; Open role with applications off; Closed role | Neither button | e2e |
| Menu | Role menu on a listed role | No "View public page" item | e2e |
| axe | Roles page and a listed role page, 1280 and 390, with `expectNoSeriousA11yIssues` | No serious or critical violations | e2e |
| Keyboard | Tab through sidebar and role header | Visible focus ring on each new control; Enter activates | e2e (focus) + screenshot |
| All | typecheck, lint, `npm test`, full `npm run e2e -- --trace off` | Pass | CI + local |
| Look | 1280 and 390, made-up data | Matches screenshots 06, 07, 08 | screenshot in PR |
