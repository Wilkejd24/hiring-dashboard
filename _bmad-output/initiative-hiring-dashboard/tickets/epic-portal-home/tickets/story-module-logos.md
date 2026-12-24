# Story 19.23: Module logos

Hiring manager, 2026-12-24: "can we use our designer and design skills added before to rethink the module logos." Three new directions were drawn first and turned down: "I really didn't hate what we had just felt the style didn't match our logo and brand." Then the same pictures redrawn in the style of the church's symbol: "lets go solid but you also need to add home and settings".

Status: built. Drawings and screens: `ux-module-logos-2026-12/` (chosen: `module-logos-3-symbol-style.png`, option 1).

## What it does
- Hiring, Onboarding, Receipts and Communications keep their pictures (two people, clipboard, receipt, megaphone) as solid shapes with the details cut out, as the cross is cut out of the church's symbol. Home and Settings have a house and a gear drawn the same way.
- The same logo shows wherever a module is named: the menu, Home's tiles and its "Needs you today" rows, the phone's top and bottom bars, the headings on the Settings page and on Getting started.
- Pages inside a module keep their thin line icons, so a module stands out from its pages. A module's own settings page does too.
- Colors are the module colors as they were, in light and dark. The church's symbol and the portal's icon are unchanged.

## How
- `LOGO` in `app/ui/icons.tsx` holds one path for each, in `currentColor`. `docs/brand/DESIGN.md`, "Module logos", says how to draw the next one.
- `tests/integration/module-logos.test.ts` fails for a module with no logo, two alike, or one with a color or stroke of its own.
- No new dependency, no migration, no setting.
