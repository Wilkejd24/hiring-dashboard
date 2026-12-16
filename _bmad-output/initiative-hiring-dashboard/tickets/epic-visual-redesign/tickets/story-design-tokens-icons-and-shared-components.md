---
id: 1
type: story
title: "Design tokens, icons and shared components"
parent: epic-visual-redesign
covers: [E10-REQ-0101, E10-REQ-0102, E10-REQ-0103, E10-REQ-0104, E10-REQ-0105, E10-REQ-0106, E10-REQ-0107, E10-REQ-0108]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/ux-redesign/ux-redesign-review.md, _bmad-output/initiative-hiring-dashboard/ux-redesign/mockups/redesign.html, docs/brand/DESIGN.md]
after: []
refined: true
hitl: false
risk: high
---

# Design tokens, icons and shared components

## Description

Puts the DESIGN.md Part 2 tokens, the Lucide icon set and the shared components in place, and restyles the shared look helpers that ~45 files already use (buttons, inputs, dialog, badges, saved message). After this story every screen picks up the new buttons, inputs, chips and dialogs without its own change. Titles become sentence case.

**Lane:** 0 (first, alone). **Data:** no data change (no migration, no new table or column).
**Source:** UX redesign review (direction A, picked 2026-12-16); DESIGN.md Part 2; mockup `redesign.html?d=a`.

## Requirements

- **E10-REQ-0101 — Tokens:** `app/globals.css` shall define every colour, radius, shadow and type token in DESIGN.md Part 2 as CSS custom properties, expose them to Tailwind through `@theme inline`, set the staff background token `--bg` and the public `--bg-public`, and define `--tabbar-h: 0px` (story 2 sets it on phones).
- **E10-REQ-0102 — Base type:** The base styles shall make h1 24px 700 sentence case (`-0.01em`), h2 18px 650, h3 15px 650, body 14px, inputs 16px below 760px; `.eyebrow` becomes 13px 600 `--text-muted`; a `.brand-headline` class (900, uppercase, `-0.01em`, 30px) shall exist and be applied to the h1 on `app/(apply)/jobs/page.tsx` and `app/(apply)/jobs/[roleId]/page.tsx` only.
- **E10-REQ-0103 — Focus and motion:** Every control shall show a 2px `--brand` focus outline with 2px offset on `:focus-visible`; hover transitions 120ms; all motion off under `prefers-reduced-motion`.
- **E10-REQ-0104 — Icons:** `app/ui/icons.tsx` shall be the only importer of `lucide-react` (pinned exact version) and export the icons listed in DESIGN.md "Icons" at 1.75 stroke, `aria-hidden` by default.
- **E10-REQ-0105 — Components:** `app/ui/` shall provide `Avatar` (initials, stable tint from an id), `Chip` (status variants: info, warning, accent, danger, success, neutral; optional icon), `Card` (with optional header: title, count, actions), `Stepper`, `Callout`, `StatTile`, `EmptyState`, `SegmentedControl` (links or buttons) and `styles.ts` with `button({variant, size})`, `input`, `select`, `textarea`, `link`, `menu` and `menuItem` class helpers, all per DESIGN.md "Components".
- **E10-REQ-0106 — Shared helpers:** `primaryButton`, `secondaryButton`, `textButton` and `inputClass` in `app/(staff)/roles/ui.tsx` shall return the new looks (keeping their names and exports); `Dialog` shall use the new radius, shadow, title size and backdrop and become a bottom sheet below 760px; `ErrorBox` and `FieldError` shall use the danger colours with a `TriangleAlert` icon; `SavedMessage` shall sit above `--tabbar-h`.
- **E10-REQ-0107 — Badges:** `app/(staff)/roles/badges.tsx` shall render every badge through the new chip looks (status colours per DESIGN.md), keeping each badge's text and exports, including `NO_CONTACT_CHIP`.
- **E10-REQ-0108 — Tests:** `tests/e2e/typography.spec.ts` shall check the new rules: staff h1 700 not uppercase; `.brand-headline` only on the jobs titles; no uppercase outside it; nothing under 12px; text under 14px at least 600 except muted 13px labels at 500+; tabular numbers kept. The uppercase check in `tests/e2e/import.spec.ts` shall allow `.brand-headline` instead of h1.

## Invariants & Boundaries

- Must not change: behaviour, routes, server actions, permissions in `src/identity/permissions.ts`, audit events, `data-testid`s, and anything under `src/`, `db/` or `worker.ts`.
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge; the "Never" list (no scoring, no AI ranking; the rating never orders or filters work).
- Accessible names stay exactly as today (epic rule 2). A glyph that becomes an icon keeps the control's old name.
- Only tokens and `app/ui/` pieces from story 1; no new hex values in class names (DESIGN.md Part 2).

### Files this story owns

- `app/globals.css`
- `app/ui/icons.tsx` (new)
- `app/ui/styles.ts` (new)
- `app/ui/avatar.tsx` (new)
- `app/ui/chip.tsx` (new)
- `app/ui/card.tsx` (new)
- `app/ui/stepper.tsx` (new)
- `app/ui/callout.tsx` (new)
- `app/ui/stat-tile.tsx` (new)
- `app/ui/empty-state.tsx` (new)
- `app/ui/segmented-control.tsx` (new)
- `app/(staff)/roles/ui.tsx`
- `app/(staff)/roles/badges.tsx`
- `app/(apply)/jobs/page.tsx` (h1 class only)
- `app/(apply)/jobs/[roleId]/page.tsx` (h1 class only)
- `package.json`
- `package-lock.json`
- `tests/e2e/typography.spec.ts`
- `tests/e2e/import.spec.ts` (uppercase check only)
- `tests/integration/ui-avatar.test.ts` (new, optional: the avatar tint is stable)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Tokens | Open any staff page | Warm grey background is still Porcelain until story 2 (the staff layout applies `--bg`); buttons, inputs, chips and dialogs show the new looks | screenshot |
| Avatar | `Avatar` for the same id twice | Same tint both times | unit |
| Names | Full e2e suite | Passes with no locator changes outside the two owned specs | e2e |
| Contrast | Primary button | White on `--accent` ≥ 4.5:1 | manual |
| All | `npm run typecheck`, `npm run lint`, `npm test`, full `npm run e2e -- --trace off` | All pass | CI + local |
| Look | 1280 and 390 wide, made-up data | Before/after screenshots in the PR match DESIGN.md Part 2 and the mockup | screenshot |

### Safari and iPhone check (person, on the preview)

On iPhone Safari, open a dialog (Note) on a profile: it rises as a bottom sheet, the 16px input does not zoom the page, and the focus ring shows when tabbing with a keyboard on the Mac.
