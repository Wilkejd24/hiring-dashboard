---
ticket: story-not-yet-opened
status: in-review
route: oneshot
route_source: auto
risk: low
date: 2026-12-15
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/epic-hiring-polish.md]
---

# Plan: Not yet opened (9.1)

**Traces:** E09-REQ-01, 02, 03, 04, 26, 27; INV-9; OKR-1.

## Decisions (builder, recorded; no question needed)

- Existing applications are backfilled as opened (`first_opened_at = created_at`, no user), so only new applications show "Not opened".
- The marker and the home count cover active applications only (no outcome, not archived).
- Opening = `getApplication` (the staff profile read) only; share-link and applicant pages use other functions and never write.
- One shared chip `NOT_OPENED_CHIP` (badges.tsx) for the list marker and the home "N not opened".
- The `application.viewed` event gains `firstOpen: boolean` (an enum-like flag, INV-9 safe).

## Code Map

- `db/migrations/0029_first_opened.sql`, snapshot, journal; `src/hiring/schema.ts` (two columns).
- `src/hiring/candidates.ts`: `markFirstOpenedTx` (UPDATE ... WHERE first_opened_at IS NULL), `firstOpenedAt` on the list item.
- `src/access/candidates.ts`: `getApplication` calls it; `src/hiring/roles.ts`: `notOpenedCount` on the roles list.
- UI: `candidate-list.tsx`, `roles/page.tsx`, `badges.tsx`.

## Verification

`npx vitest run tests/integration/first-opened.test.ts`; typecheck, lint, unit, integration, e2e.
