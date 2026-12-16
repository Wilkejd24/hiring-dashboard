---
ticket: story-who-moved-them
status: in-review
route: oneshot
route_source: auto
risk: low
date: 2026-12-16
---

# Plan: Who moved them (9.2)

**Traces:** E09-REQ-05, 06, 26, 27; INV-9. No migration, no new read: the profile already loads its history.

- `src/hiring/history.ts` `latestStageEntry`: the newest of added, imported, applied or stage_changed; "moved" only for a stage_changed with a staff actor, otherwise "since {date}".
- `app/(staff)/format.ts` `timeAgo`; `page.tsx` shows `stage-since` beside the stage of an open application (an ended one already says who and when).
- Tests: `tests/integration/history.test.ts`; `profile.spec.ts` asserts "moved by {name}, just now".
- Decision: a candidate added by a person, imported or applied online reads "since {date}" (the spec's no-staff-actor case); the stage strip is unchanged.
