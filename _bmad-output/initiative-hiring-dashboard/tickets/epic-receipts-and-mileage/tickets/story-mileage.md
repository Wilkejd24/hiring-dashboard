# Story 21.3: Mileage

A person logs a trip and sees the miles and the amount. Phone first, in the look of `ux-receipts-2026-12/`. Behaviour and wording: the old app (`src/lib/{geo,places,mileage,mileage-view,usual-trips}.ts` and its mileage screens). Tables exist (`src/receipts/schema.ts`), and so do the rate and rounding rules (`src/receipts/mileage.ts`).

## Log a trip
- Date (today), From, To, purpose, round trip. Places by search as the person types, "Here" on request, and shortcuts for Church and Home.
- Driving miles are filled in from the two places and can be changed by hand. Miles are one way; round trip doubles them, and the screen says so: "12.4 miles each way, 24.8 in all".
- The amount shows at once, with the rate of the trip's date. No rate for the date: say so, and save the trip anyway.
- A usual trip: save one, add it again with one tap for today, rename, remove.

## Place search
- The free services the old app uses, called from the server only, never from the browser: Photon for places, OSRM for driving miles. Keep its rules: 4-second limit, no retry, US only, nearest first, "Farther away" past 45 miles. A generic client name; nothing about the person or the church is sent beyond the search text and a rounded point to search near.
- Search or routing down: a clear line, and miles typed by hand still work.
- Limits must hold across Workers, where memory is not shared: use the app's existing way of limiting. Cache only what is not personal.
- Location is asked for only when the person taps "Here", never on opening the page. If the site's headers or policies block it, change only what this needs, for these pages.

## Trips
- List by month: date, purpose, from and to, miles, amount, state in words. Month and year totals, rounded once on the total, never per trip; the screen's lines need not add up to the cent, the total is right.
- Change or delete one that is not handed in. Deleting asks first.
- My places: Home and the area to search near, set by the person, seen by nobody else, and never in a report. The church's place is set in Settings → Receipts by people who may set it up; add it there.

## Rules
Own trips only, by the access layer. The module's "Open to" setting holds for every page, action and search route. No place, purpose or coordinates in logs, audit details or error messages.

## Tests
Another person, finance without a hand-in, and a closed module are refused on every read, change and search. Round trip, rate change between two trips, no rate, rounding on the total. Search and routing: fake services only, never the real ones; slow, down, nonsense answers. Browser: log a round trip on a phone, add it again as a usual trip.
