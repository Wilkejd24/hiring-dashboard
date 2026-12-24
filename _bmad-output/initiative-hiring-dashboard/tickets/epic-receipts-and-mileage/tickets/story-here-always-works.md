# Story 21.9: "Here" always works

Hiring manager, 2026-12-24, with a picture of Log a trip: "got this error when using here on the milelage log". The message was "Couldn't name this spot. Search for the place instead."

## What is wrong
- The phone gave a location, but the place service gave no name, and the portal then threw the location away. The miles only need the location.
- `nameHere` (`src/receipts/places.ts`) treats a failing service and an empty answer the same, so the person can't tell which it was.
- On 2026-12-24 the place service (Photon) failed 8 of 12 test calls from HQ's machine, each after about 5 seconds; good answers took under 1 second. That is the likely cause, not proven for the hiring manager's own try. Search uses the same service, so "search instead" was poor advice.
- The old app also used a road's own name (`osm_key` highway with a `name` and no `street`). That step was lost in the move.

## Requirements
1. **The location is never thrown away.** When no name is found, the trip keeps the spot and its miles are worked out as usual. The place shows as "Current location" (the hiring manager's words) with one short box, "What is this place?". What is typed becomes its name. Saving without a name asks for one there, in place.
2. **More chances to find a name**, in this order: a saved place within 0.1 mile (no service is called); Photon, given up after 2 seconds; OpenStreetMap's own Nominatim `/reverse`, given up after 3 seconds. A business only within 30 m, then house number and street, then street, then a road's own name with its town. Never only a town.
3. Nominatim is used for Here only, one call per tap, never for search as someone types (its usage policy forbids that), with the generic client name and no personal details. Like Photon it gets only the point, rounded to 4 decimals. It is treated as untrusted in the same way. US only.
4. **Search**: when Photon fails, try it once more, and give up within 5 seconds in all. If it still fails, say "Place search isn't answering. Type the place and the miles." and let the trip be saved that way. An empty answer keeps its own message.
5. If the phone refuses the location, the present message stays.
6. My places (`mileage/places/my-places.tsx`) uses the same lookup: when there is no name it says whether nothing was found or the service isn't answering.
7. The map credit on the page also covers OpenStreetMap, if it doesn't already.
8. Nothing about a place, a point or a search is logged.

## Constraints
No migration, no new dependency, no key, no paid service. Only `src/platform/places.ts` calls map services. Tests use the fake transport and never call the real ones. No real addresses or church location in files, tests or pictures.

## Done when
- With both services failing, tapping Here keeps the spot, gives miles, and saves with a typed name.
- With Photon failing and Nominatim answering, Here shows the street address.
- A road with only a `name` is used. A saved place still wins without any call.
- Search recovers when the first call fails and the second answers.
- Phone and laptop, light and dark, no fixed colors.
