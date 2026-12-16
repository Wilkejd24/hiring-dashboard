---
ticket: story-suggest-the-message-for-the-stage
status: in-review
route: full
route_source: auto
risk: low
date: 2026-12-16
---

# Plan: Suggest the message for the stage (9.6)

**Traces:** E09-REQ-23..27; INV-9; OKR-2. No migration: an optional `suggestedTemplateId` per stage in the setup definition JSON.

- Definition: `stageSchema.suggestedTemplateId` (uuid, nullish); `normalizeDefinition` and `sameStages` treat absent and null alike.
- Save: `saveStages` drops a suggestion for a retired or unknown template, so setup still saves (E09-REQ-23).
- Setup: each stage row has "Suggest after a move here" (a select of active templates), shown only when the user can send messages.
- Offer: after a stage move the Move dialog announces it; the profile offers "Send {template name}?" with Not now, using the application's own version's stage and only active templates. "Open {name}" opens the Send dialog filled in. Nothing records or sends until a person presses Send (E09-REQ-25).
- Decision: the offer uses the role's current suggestion for the stage (an application on an older setup version still gets it); a retired template offers nothing.
