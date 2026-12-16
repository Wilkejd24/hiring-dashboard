---
ticket: story-a-note-on-a-move-or-rating
status: in-review
route: oneshot
route_source: auto
risk: low
date: 2026-12-16
---

# Plan: A note on a move or rating (9.3)

**Traces:** E09-REQ-07, 08, 09, 10, 26, 27; INV-9. No migration: the note is the history entry's `reason`.

- Move: a forward move already took an optional reason shown on the timeline (Epic 7 story 14). It is now capped at 300 characters (`moveStageTx`; a move back keeps its required reason up to 1,000); the dialog says "Optional note, up to 300 characters."
- Rating: `ratingSchema.note` (optional, 300) saved by `setRatingTx` as the `rating_changed` reason; `rating-control.tsx` gets a small "Add a note" link that opens one line, sent with the next change. The timeline already shows an entry's reason.
- INV-9: the `application.rated` event stays from/to only. The same rating with a note records nothing.
- Decision (minimal UI): the note is typed before choosing the rating, because the rating saves on selection; no editing of a saved entry (history stays append-only).
