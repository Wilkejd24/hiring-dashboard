# Story 19.25: A module's color on hover in the menu

Hiring manager, 2026-12-24: "i'd love if every time you hover over a button on the menu it would change to that moduels color. What do you think? How woudl htat look?" They were given a page to try with a mouse and two choices for inside a module, and chose the second: "Build 2 Home only".

Status: built. Try-it page and pictures: `ux-menu-hover-2026-12/` (chosen: option 2).

## What it does
- On the white menu (Home and Settings), the button under the mouse fills with its module's color. Its words, logo and number take that color's text, so Onboarding's wheat has dark words. Home and Settings turn a soft charcoal.
- Only that button changes. The page that is open keeps its own look.
- Inside a module the menu stays as it was: a button changes shade.
- A 120ms fade of color, nothing moves, and none with reduced motion. The keyboard gets the same color plus the focus ring. Dark mode adds a thin light edge. Phones have no such menu and don't change.

## How
- `moduleTint` in `app/(staff)/module-colors.ts` names each entry's two colors from the module variables; `sidebar.tsx` uses them only on the white menu.
- Moving between modules still changes the frame at once (story 19.6): words and logo fade in only.
- No new dependency, no migration, no setting.
