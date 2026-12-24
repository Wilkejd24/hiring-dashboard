# Story 19.20: Portal logo and app icon

Hiring manager, 2026-12-24: "Q, the clipboard" (after six rounds; drawings and the artist brief are in `ux-portal-logo-2026-12/`). It has to work in light and dark mode.

Status: built. Screens: `ux-portal-logo-2026-12/built-portal-icon.png`.

## What it does
- The staff portal has its own icon: the church's symbol, unchanged, on a clipboard. It is in the tab, on a phone's home screen, on the sign-in page, in the side menu and in the phone's top bar.
- Its name under the icon is CCC Staff. "Put the portal on your phone" shows both.
- Job, applicant, committee and new hire pages, the listing previews, link cards and emails keep the church's symbol.

## How
- `public/staff-app/` holds the drawing, its sizes and the manifest; `app/ui/staff-icon.tsx` names them for the staff pages and sign-in. Pages choose their icon, not the address, because static files are the same on both addresses.
- The manifest says `display: browser`, not `standalone`. On an iPhone an icon that opens as its own app keeps its own cookies, and the emailed link opens in Safari, so the app would never be signed in. iPhones before iOS 26 have no switch to turn that off. This is from the code and public write-ups, not tested on an iPhone. A code to type in the sign-in email would allow `standalone`; that is a story of its own.
- No change to sign-in, no migration.
- Someone who already saved the portal keeps the old icon until they remove it and add it again.
