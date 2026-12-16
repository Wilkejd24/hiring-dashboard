---
id: 9
type: story
title: "Public pages restyle"
parent: epic-visual-redesign
covers: [E10-REQ-0901, E10-REQ-0902, E10-REQ-0903, E10-REQ-0904, E10-REQ-0905, E10-REQ-0906]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/ux-redesign/ux-redesign-review.md, _bmad-output/initiative-hiring-dashboard/ux-redesign/mockups/redesign.html, docs/brand/DESIGN.md]
after: [2, 3, 4, 5, 6, 7, 8]
refined: true
hitl: false
risk: medium
---

# Public pages restyle

## Description

Brings the public pages onto the shared components on Porcelain: sign-in, the jobs list and job page (uppercase brand headline kept), the apply form, the applicant page and welcome page under /my, the welcome tasks, the expired and link-again pages, the /r link opener and the committee review link.

**Lane:** last. **Data:** no data change (no migration, no new table or column).
**Source:** UX redesign review (direction A, picked 2026-12-16); DESIGN.md Part 2; mockup `redesign.html?d=a`.

## Requirements

- **E10-REQ-0901 — Surface:** Public pages shall use `--bg-public` (Porcelain), a white header with the shield mark and "Christ Community Church", and the shared cards, inputs and buttons.
- **E10-REQ-0902 — Headline:** The jobs list and job page titles keep `.brand-headline`; every other public title is sentence case ("Welcome, Fiona", not uppercase).
- **E10-REQ-0903 — Sign-in:** Sign-in shall be one centred card with the shield mark, "Sign in to Hiring", the email field and the primary button; texts kept.
- **E10-REQ-0904 — Apply:** File inputs shall use the shared file look; assessment fields shall look like expandable rows, not inputs; the sticky Apply bar uses the shared look; 44px touch targets and 16px inputs kept.
- **E10-REQ-0905 — Welcome:** The welcome page shall use cards with icons for When and where, What to bring, and the task list rows with status chips.
- **E10-REQ-0906 — Review link:** The committee review pages shall use the same cards, chips and buttons as the staff profile.

## Invariants & Boundaries

- Must not change: behaviour, routes, server actions, permissions in `src/identity/permissions.ts`, audit events, `data-testid`s, and anything under `src/`, `db/` or `worker.ts`.
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge; the "Never" list (no scoring, no AI ranking; the rating never orders or filters work).
- Accessible names stay exactly as today (epic rule 2). A glyph that becomes an icon keeps the control's old name.
- Only tokens and `app/ui/` pieces from story 1; no new hex values in class names (DESIGN.md Part 2).

### Files this story owns

- `app/sign-in/**`
- `app/(apply)/**`
- `app/(review)/**`
- `app/r/**`
- `tests/e2e/apply.spec.ts` (computed-style checks only, if sizes change)
- `tests/e2e/steps.spec.ts` (computed-style checks only, if sizes change)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Apply | 390 wide | No sideways scroll, 44px targets, 16px inputs | e2e |
| Headline | Jobs page | Uppercase brand headline; other public h1 sentence case | e2e |
| All | `npm run typecheck`, `npm run lint`, `npm test`, full `npm run e2e -- --trace off` | All pass | CI + local |
| Look | 1280 and 390 wide, made-up data | Before/after screenshots in the PR match DESIGN.md Part 2 and the mockup | screenshot |

### Safari and iPhone check (person, on the preview)

On iPhone Safari, apply to a made-up job with a PDF: the file picker opens, the sticky Apply bar shows until the form is in view, and the welcome page reads well without zooming.
