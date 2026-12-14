---
id: 6
type: story
title: "Readable type in the staff app"
parent: epic-candidate-profiles-and-notes
covers: []
okrs: []
invariants: []
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/typography-options.html]
after: [2, 3]
refined: true
hitl: false
risk: low
---

# Readable type in the staff app

## Description

Staff can read every label, title and badge easily. The app and its sign-in email use only the system sans, in sentence case, with no serif, mono or italic. This follows DESIGN.md "App typography (staff app)", option A in the typography mockup.

## Requirements

- **REQ-01 — One typeface:** The hiring dashboard shall render all staff-page text and the sign-in email in the system sans font stack.
- **REQ-02 — No brand display fonts:** The hiring dashboard shall not load Instrument Serif or Roboto Mono on any page.
- **REQ-03 — Sentence case:** The hiring dashboard shall show labels, eyebrows, section titles, table headers and badges in sentence case.
- **REQ-04 — Page title kept:** The hiring dashboard shall keep each page title (h1) in Black weight uppercase.
- **REQ-05 — No italic:** The hiring dashboard shall show history reasons upright, set off by a left rule.
- **REQ-06 — Minimum size:** The hiring dashboard shall render no text smaller than 12px.
- **REQ-07 — Minimum weight:** The hiring dashboard shall render text smaller than 14px at weight 600 or heavier.
- **REQ-08 — Letter spacing:** The hiring dashboard shall apply letter spacing above 0.01em to no text.
- **REQ-09 — Figures line up:** The hiring dashboard shall render counts and dates in table columns with tabular figures.
- **REQ-10 — Words, not codes:** The access log shall show each outcome badge with a capitalized word, such as "Allowed".

## Invariants & Boundaries

- Must not change: page structure, copy, colours, focus outline, badge colours and every `data-testid`.
- Must not change: the church brand table in DESIGN.md or the brand font files in `docs/brand/fonts/`.
- Out of scope: the Epic 2 screens mockup (`epic-2-screens.html`) is not restyled; DESIGN.md "App typography" overrides it.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-01, REQ-02 | Load Roles, a role, a profile, Users, Access log, Sign-in | Computed `font-family` of every text node starts with the system stack; no font request for Instrument Serif or Roboto Mono | End-to-end test (Playwright, computed style and network log) |
| REQ-03, REQ-08 | Same pages | No element except h1 has `text-transform: uppercase`; no `letter-spacing` above 0.01em | End-to-end test |
| REQ-04 | Any page | h1 is weight 900, uppercase | End-to-end test |
| REQ-05 | Profile with a declined-then-reopened history entry | Reason has `font-style: normal` and a left border | End-to-end test |
| REQ-06, REQ-07 | Same pages | No computed `font-size` under 12px; text under 14px has weight 600 or more | End-to-end test |
| REQ-09 | Role list and candidate list | Count and date cells have `font-variant-numeric: tabular-nums` | End-to-end test |
| REQ-10 | Access log with an allowed and a refused entry | Badges read "Allowed" and "Refused" | End-to-end test |
| REQ-01 | Sign-in email HTML | Header line uses the sans stack, no uppercase, no letter spacing | Unit test on the email template |

Verify: In Safari on the deployed preview, the hiring manager opens Roles, a role, a candidate profile, a dialog, Users and the access log, and sees no thin spaced capitals, serif titles or italic text.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes.md
- design — docs/brand/DESIGN.md, App typography (staff app)
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/typography-options.html, option A
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md, Component patterns; Voice and microcopy

## Notes

- Decision (2026-12-14): The hiring manager chose option A, "sans only, no serif or mono", after reading the deployed app in Safari. Sally wrote the rules into DESIGN.md "App typography (staff app)".
- Build list (Sally, UX). This is the full change set, found by searching `app/` and `src/` on 2026-12-14:
  1. `app/globals.css`: delete the four `@font-face` rules; delete `--font-serif` and `--font-mono` from `:root` and `@theme inline`; replace the base rules with the CSS block in DESIGN.md "App typography" (h2 bold sans, h3 600, h4 16px 700, `.eyebrow` 13px 600 Espresso, sentence case, no tracking). Add `.data-label` only if a separate table-header class is wanted; otherwise reuse `.eyebrow`.
  2. Table headers, 4 places: `app/(staff)/page.tsx` (roles table), `app/(staff)/roles/[roleId]/page.tsx` (candidate table), `app/(staff)/users/page.tsx`, `app/(staff)/access-log/page.tsx`. Replace `font-mono text-[11px]/text-xs font-normal|font-medium uppercase tracking-…` with `text-[13px] font-semibold text-espresso`.
  3. Badges, 4 places: `app/(staff)/roles/badges.tsx` `BASE`, `app/(staff)/users/fields.tsx` (Active/Inactive), `app/(staff)/access-log/page.tsx` (outcome badge), `app/(staff)/roles/[roleId]/setup/stage-editor.tsx` (version pill). Use `text-xs font-semibold`, no `font-mono`, no `uppercase`, no `tracking-*`. In the access log, show the outcome as a capitalized word (REQ-10).
  4. Small inline labels, 5 places: `rating-control.tsx` (2), `applications/[applicationId]/page.tsx` (Stage, Reason), `move-menu.tsx` (menu section label). Replace with `className="eyebrow"` or `text-[13px] font-semibold text-espresso`.
  5. Header role tag: `app/(staff)/layout.tsx` `data-testid="app-role"`. Use `text-[13px] font-semibold`, no mono or uppercase.
  6. Plain mono numbers, dates and IDs, 12 places: `app/(staff)/page.tsx` (count, opened date), `roles/[roleId]/page.tsx` (stage count, document count, added date), `stage-editor.tsx` (step number, 11px → 12px), `history-card.tsx` (timestamp, 11px → 12px), `access-log/page.tsx` (action, record type, record link, record ID input). Replace `font-mono` with `tabular-nums`, and any `text-[10px]`/`text-[11px]` with `text-xs`.
  7. Italic: `history-card.tsx` reason `<q>`. Remove `italic` and add `border-l-2 border-alabaster pl-2`.
  8. h2 (7 places, including the shared dialog in `app/(staff)/roles/ui.tsx`): no class change. The new base h2 rule makes them bold sans. Check `text-2xl` still looks right and lower it to `text-xl` if needed.
  9. h4 (9 places) and `.eyebrow` (24 places in 14 files): no class change. The base rules carry it.
  10. Email: `src/identity/email-templates.ts` header `<p>`. Use the sans stack, `font-size:13px;font-weight:600;color:#5F483D`, no uppercase or letter spacing. Update its unit test if one asserts the style.
  11. Fonts: delete `public/fonts/` (the four TTFs). The brand copies stay in `docs/brand/fonts/`. Change `tests/e2e/sign-in.spec.ts` line ~108, which requests `/fonts/RobotoMono-VariableFont_wght.ttf` as a public path: drop that path from the list, or swap in another static public file.
  12. Search guard: after the change, `grep -rnE "font-mono|font-serif|uppercase|tracking-|italic" app src` should match only the h1 rule in `globals.css`.
- Assumption: the access-log record ID input loses mono. IDs stay readable in the sans with tabular figures. Confirmed by "no serif or mono".
