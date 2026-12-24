# Story 19.11: Dark mode

Hiring manager, 2026-12-24: "also rehtink light/dark modes. The app looks great in light mode. Not so great in dark." / "I just want to make sure contrast is good"

Status: approved 2026-12-24 ("Build this look"). Drawings, notes and checked colors in `ux-dark-mode-2026-12/`.

## What it does
- Staff pages have a dark look of their own. They follow the device; the user menu offers Same as my device, Light and Dark. The choice stays on that browser, in a cookie. No migration.
- No flash: the server writes the colors for the section and the choice into the first HTML.
- Light mode is unchanged. Public, applicant, new hire and committee pages, the listing preview, prints, PDFs and emails stay light.
- `color-scheme` and `theme-color` say what each page supports, so browsers and extensions that respect it stop recoloring. An extension that recolors every page anyway can't be prevented.

## How
- Dark values are in `app/(staff)/dark-colors.ts` only; screens use the shared variables (DESIGN.md "Dark mode").
- `tests/integration/dark-colors.test.ts` checks contrast, that no variable is left behind, and that no staff screen has a fixed color.
- `tests/e2e/dark-mode.spec.ts` checks the choice, reloads, prints, public pages, and axe on the main pages.
