---
type: epic
title: "Visual redesign"
parent: initiative-hiring-dashboard
covers: [CAP-1, CAP-2, CAP-3, CAP-4, CAP-5, CAP-6, CAP-7, CAP-8, CAP-10, CAP-11, CAP-12]
okrs: [OKR-1, OKR-2, OKR-3]
invariants: [INV-1, INV-2, INV-4, INV-5, INV-6, INV-8, INV-9]
sources: [_bmad-output/initiative-hiring-dashboard/ux-redesign/ux-redesign-review.md, docs/brand/DESIGN.md]
companions: [_bmad-output/initiative-hiring-dashboard/ux-redesign/mockups/redesign.html, _bmad-output/initiative-hiring-dashboard/ux-redesign/directions/a-clear-sidebar]
after: []
refined: true
risk: medium
---

# Visual redesign

## Description

The hiring manager said the app "still feels clunky" and does not look "clean and modern like BambooHR". On 2026-12-16 they picked direction **A, Clear sidebar** from Sally's [redesign review](../../ux-redesign/ux-redesign-review.md), with C's greeting line on Needs you and B's Properties column on wide screens. They also chose sentence-case titles in the staff app and a warm-grey (`#F5F4F2`) staff background, with Porcelain kept on the public pages.

This epic restyles every screen to the design system in [`docs/brand/DESIGN.md` Part 2](../../../../docs/brand/DESIGN.md). **It changes how things look, not what they do.** It adds no data, changes no rule and removes no feature.

## Outcome

Every staff screen uses the sidebar shell, the tokens and the shared components. The phone has a bottom tab bar. The public pages share the same components on Porcelain. The look matches the mockup [`redesign.html?d=a`](../../ux-redesign/mockups/redesign.html) and its [screenshots](../../ux-redesign/directions/a-clear-sidebar/).

## Rules for every story

1. **Behaviour unchanged.** Same routes, actions, permissions, data, audit events, `data-testid`s and server code. No change under `src/`, `db/` or `worker.ts`.
2. **Accessible names unchanged.** Buttons, links, tabs, menu items, labels and headings keep their accessible names, including names that contain a glyph today (for example "Move ▾", 23 uses in e2e). When a visible glyph becomes an icon, the icon is `aria-hidden` and the control keeps its old name (an `aria-label` or visually hidden text), so e2e locators keep working. Renaming is out of scope.
3. **Own files only.** A story changes only the files it lists. A change needed in another story's file goes to BMad HQ, not into the diff. The perf work (`claude/perf-*`) owns every `loading.tsx` and any skeleton it adds. Restyle those only after it lands, and only in the story that owns that route.
4. **Tokens, not hex.** New classes use the tokens and `app/ui/` pieces from story 1. No new hard-coded hex values in class names.
5. **Tests.** `npm run typecheck`, `npm run lint` and `npm test` pass. Before merging, run the **full** e2e suite (`npm run e2e -- --trace off`), not part of it (README).
6. **Screenshots.** Each story adds before and after screenshots at 1280 and 390 wide to its PR, using made-up data only (`_bmad-output/initiative-hiring-dashboard/ux-redesign/tools/`).

## Lanes

Story 1 lands first and alone. Lanes A to D then run in parallel, and each lane's stories run in order. Story 9 (public pages) runs last, after lanes A to D are merged.

| Lane | Stories (in order) | Area |
|---|---|---|
| 0 | 1 | tokens, icons, shared components, shared look helpers |
| A | 2 → 6 | staff shell (sidebar, top bar, phone tab bar) → settings, search, records, admin pages |
| B | 3 → 4 | Needs you → roles list and role candidate list |
| C | 5 → 7 | profile header, stepper, callout, phone action bar → profile cards, profile dialogs, Properties column |
| D | 8 | role setup, import, committee link and decisions pages |
| last | 9 | public pages: sign-in, jobs, apply, `/my` (applicant and welcome), committee review link |

## Stories

| # | Story | Lane | After |
|---|---|---|---|
| 1 | [Design tokens, icons and shared components](tickets/story-design-tokens-icons-and-shared-components.md) | 0 | — |
| 2 | [Sidebar, top bar and phone tab bar](tickets/story-sidebar-top-bar-and-phone-tab-bar.md) | A | 1 |
| 3 | [Needs you home restyle](tickets/story-needs-you-home-restyle.md) | B | 1 |
| 4 | [Roles list and candidate list restyle](tickets/story-roles-list-and-candidate-list-restyle.md) | B | 3 |
| 5 | [Profile header, stepper and phone action bar](tickets/story-profile-header-stepper-and-phone-action-bar.md) | C | 1 |
| 6 | [Settings, search and records pages restyle](tickets/story-settings-search-and-records-restyle.md) | A | 2 |
| 7 | [Profile cards, dialogs and Properties column](tickets/story-profile-cards-dialogs-and-properties-column.md) | C | 5 |
| 8 | [Role setup, import, committee and decisions restyle](tickets/story-role-setup-import-committee-and-decisions-restyle.md) | D | 1 |
| 9 | [Public pages restyle](tickets/story-public-pages-restyle.md) | last | 2, 3, 4, 5, 6, 7, 8 |

## Out of scope

- New features, new data and new screens.
- Renaming controls (see rule 2). A later clean-up can remove glyphs from accessible names.
- Dark mode.
- Real logo files: the sidebar uses a simplified shield mark until vector logos are added to `docs/brand/logos/` (DESIGN.md "Logos").
