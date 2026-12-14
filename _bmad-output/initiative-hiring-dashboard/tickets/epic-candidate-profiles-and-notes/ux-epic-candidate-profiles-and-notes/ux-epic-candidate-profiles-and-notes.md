---
title: "Candidate profiles and notes — epic UX"
template: ux-epic
label: "Epic UX Design"
version: 1.1.0
category: ux-product
status: final
created: "2026-12-14"
updated: "2026-12-14"
sources:
  - ../epic-candidate-profiles-and-notes.md
  - ../prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md
  - ../tickets/story-open-a-role-and-add-candidates.md
  - ../tickets/story-every-document-in-the-profile.md
  - ../tickets/story-notes-ratings-stages-and-history.md
  - ../tickets/story-bring-in-hires-under-way.md
  - ../tickets/story-find-a-candidate.md
  - ../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - ../../../../../docs/brand/DESIGN.md
  - app/(staff)/layout.tsx and app/globals.css (shipped staff shell)
  - BambooHR applicant tracking, as summarized in the epic PRD
---

# Candidate profiles and notes — epic UX

## Table of Contents

- [Context and inherited system](#context-and-inherited-system): inputs, the inherited DESIGN.md, no local DESIGN.md
- [Screens and IA](#screens-and-ia): every surface, its route and the requirements it covers
- [Flows and journeys](#flows-and-journeys): E02-UJ-1 to E02-UJ-7 as screen paths
- [States and edge cases](#states-and-edge-cases): empty, loading, error, permission, stale; the move storyboard
- [Component and visual deltas](#component-and-visual-deltas): badges, chips, rating control, viewer
- [Microcopy and accessibility](#microcopy-and-accessibility): voice, do and don't, keyboard
- [Mockups and visual references](#mockups-and-visual-references): the clickable screens
- [System impact and deferred](#system-impact-and-deferred): shell width, header search, stage identity
- [Open questions](#open-questions)

## Context and inherited system

This run settles the screens, flows and states for [Candidate profiles and notes](../epic-candidate-profiles-and-notes.md). The behavior contract is the companion **[EXPERIENCE.md](EXPERIENCE.md)**, and story tickets cite its `#section` anchors and `E02-UX-nn` rule IDs. The clickable screens are in [mockups/epic-2-screens.html](mockups/epic-2-screens.html). **EXPERIENCE.md wins over the mockup, and the [epic PRD](../prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md) wins over both.**

- **Requirements:** E02-REQ-01 to E02-REQ-61 and journeys E02-UJ-1 to E02-UJ-7 are settled. This run does not reopen them.
- **Design system:** the parent [DESIGN.md](../../../../../docs/brand/DESIGN.md) is inherited read-only. There is no `ux-system` run for the initiative. **No local DESIGN.md:** this epic adds no tokens. Every color, font and pattern comes from the parent.
- **Architecture:** One gate for applicant data (AD-4), Position setup is versioned (AD-5), and Files are private (AD-6) shape the download, version and permission behavior.
- **Shipped UI:** the staff header, the test-data banner and the `:focus-visible` outline stay as built.
- **Reference product:** BambooHR's applicant tracking, wherever the PRD doesn't decide.

Hiring manager decisions in this run (2026-12-14):

| Decision | Choice |
|---|---|
| Profile layout | Full page, two columns: details, documents and other applications on the left; notes above history on the right |
| Candidate list | Sortable table with stage filter chips; no pipeline board |
| Devices | Laptop first; on a phone you can read, view documents and write notes |
| Mockups | Styled clickable screens |
| Moving a candidate | One **Move ▾** menu (stages, then Decline, Withdrew and Record hire), all through one reason dialog |
| Navigation | Roles is the staff home; a search box is in the header |
| Search results | A snippet around each match, with the source named |
| Document preview | A large viewer over the page |
| Clearing a rating | Allowed and logged |
| List default | Active applications only; Ended and All are chips |
| Stage names on older versions | Show the newest name; needs stable stage identity (see [System impact](#system-impact-and-deferred)) |
| Role title and flags | Editable at any status except Filled; no new setup version |
| Reopening an application | Only while its role is Open or On Hold |
| Phone profile order | Header, Notes, Documents, Details, Other applications, History |
| Plain-text files | Download only, like Word files |

## Screens and IA

| Surface | Reached from | Purpose | Covers REQ |
|---|---|---|---|
| [Roles home](EXPERIENCE.md#roles-home) | Sign-in; the header **Roles** link | Roles grouped by status; create a role | E02-REQ-01, 02, 03, 41 |
| [Role page, Setup tab and stage editor](EXPERIENCE.md#role-page-and-stage-editor) | A role row; a new Draft | Title, flags, status changes, stages and setup versions, close-out | E02-REQ-02 to 06, 08, 09, 41, 46, 49 |
| [Role candidate list](EXPERIENCE.md#role-candidate-list) | A role row (default tab) | Stage, rating, document count, source, sorting, chips | E02-REQ-12, 15, 26, 28, 33, 36, 47, 61 (Import CSV on every role past Draft) |
| [Candidate profile](EXPERIENCE.md#candidate-profile) | A list row, search result, or other application | One application: header, details, warnings, other applications | E02-REQ-12, 14, 15, 28, 51, 52 |
| [Documents card and viewer](EXPERIENCE.md#documents) | The profile | Upload, refused files, preview, 5-minute download, remove, not searchable | E02-REQ-11, 16 to 20, 45, 53, 59, 60 |
| [Notes, rating and history](EXPERIENCE.md#notes-rating-and-history) | The profile | Shared notes, own-note edit, rating, full history | E02-REQ-21 to 26, 32 |
| [Move menu and reason dialog](EXPERIENCE.md#moves-and-outcomes) | The profile header | Stage moves, decline, withdrawal, hire, reopen | E02-REQ-27 to 31, 48, 54, 55, 56 |
| [Add candidate dialog](EXPERIENCE.md#add-candidate) | The role page | Name and optional fields, same person, duplicate | E02-REQ-10 to 13, 40, 47 |
| [Import](EXPERIENCE.md#import) | **Import CSV** on the role page | Choose a file, match stages, review, done | E02-REQ-07, 33 to 36, 57, 58 |
| [Search results](EXPERIENCE.md#search) | The header search box | Across roles or one role; named matches with snippets | E02-REQ-37, 38, 39, 45 |

**Not shown on screen:** E02-REQ-07 (version linking, shown only as "Setup version n"), E02-REQ-42 (data access layer) and E02-REQ-44 (text extraction). Stories 1, every story, and 5 own them. Permissions for every surface (E02-REQ-43, E02-REQ-50) are in [EXPERIENCE.md#permission-patterns](EXPERIENCE.md#permission-patterns). The full map is in [EXPERIENCE.md#requirement-map](EXPERIENCE.md#requirement-map).

## Flows and journeys

The seven PRD journeys, each traced as a screen path with its high point and failure branch, are in [EXPERIENCE.md#key-flows](EXPERIENCE.md#key-flows). The spine:

```mermaid
flowchart LR
  H[Roles home] -->|New role| S[Setup tab: Draft stages]
  S -->|Open role| L[Candidates tab]
  L -->|Add candidate / Import CSV| P[Profile]
  H --> L
  Q[Header search] --> R[Search results] --> P
  P -->|Move ▾ + reason| P
  P -->|Decline / Withdrew + reason| E[Ended: Reopen…]
  E -->|Reopen + reason| P
  P -->|Record hire + reason| L
  L -->|Role status ▾ → Mark filled + count| H
```

- **Open a role with its own stages (E02-UJ-1).** The high point is the close-out dialog, which says how many applications it will decline before it saves.
- **Add a candidate by hand (E02-UJ-2).** The "Same person" note shows before saving. A duplicate in the role opens the existing profile.
- **Every document lives in the profile (E02-UJ-3).** Refused files are named, and the others attach.
- **Shared notes and the rating (E02-UJ-4).** Chad never sees controls he can't use.
- **Moves with reasons (E02-UJ-5).** Every move goes through one dialog.
- **Import hires under way (E02-UJ-6).** Nothing saves before "Import n candidates".
- **Find by document text (E02-UJ-7).** The snippet shows why a candidate matched.

## States and edge cases

The full matrix and rules are in [EXPERIENCE.md#state-patterns](EXPERIENCE.md#state-patterns) and [EXPERIENCE.md#permission-patterns](EXPERIENCE.md#permission-patterns). The edge cases particular to this epic:

| Case | Behavior | Rule |
|---|---|---|
| Removing a stage that holds candidates | Refused inline, with the count | E02-UX-13 |
| Stage changes past Draft | Batched behind **Save stages** with the version banner | E02-UX-10, 11 |
| Older setup version | Newest stage name; removed stages keep their own name with a "v1" tag; until stable stage identity exists, own version's name with a "vN" tag; the Move menu offers only that version's stages | E02-UX-19, 19a, 65, 67 |
| Reopening a Closed role | Close-out declines stay Declined; reopen them one at a time | E02-UX-19c, 71a |
| Server refusal | Permission refusals say "Only the hiring manager can do that."; stale-record refusals show the server's message and reload | E02-UX-100, 104 |
| No email address | Wheat banner on the profile, ⚠ in the list, no same-person check | E02-UX-22, 34 |
| Email that belongs to someone else | Edit refused, other person named and linked | E02-UX-36 |
| Mixed upload | Good files attach; one error names each refused file | E02-UX-42 |
| Storage down | One error, nothing saved | E02-UX-43 |
| Word file opened | Viewer says preview isn't available, offers Download | E02-UX-46 |
| Expired download link | Storage refuses it; download again from the profile | E02-UX-48 |
| Ended application | **Reopen…** replaces **Move ▾**; Hired has neither | E02-UX-71 |
| Leaving with an unsaved note or unsaved stages | Confirm before discarding | E02-UX-15, 56 |
| Network failure on save | Text kept; "Couldn't save…" | E02-UX-99 |

**Keyframes for a move on the profile:** K0, the header shows the stage and **Move ▾** → K1, the menu is open → K2, the reason dialog, with the verb button disabled until there's a reason → K3, saving, with the button showing "Move…" → K4, success: the dialog closes, the header updates, the history gains a top row, and a 4-second message shows. An error at K3 keeps the dialog and the reason and shows the message (E02-UX-99, E02-UX-100).

**Offline:** there is no offline mode. Every save fails visibly and keeps what was typed.

## Component and visual deltas

No new tokens. This epic adds these components, all built from parent tokens and specified in [EXPERIENCE.md#component-patterns](EXPERIENCE.md#component-patterns):

- **Badges.** Role status, outcome, rating, source and flag, in Roboto Mono uppercase. Clay is reserved for Declined, so "Not a fit" is a grey outline (E02-UX-60).
- **Stage filter chips** with counts.
- **Segmented rating control.** The selected rating is filled Terracotta with white bold text, which fits DESIGN.md's large-text rule for white on Terracotta.
- **Move menu and reason dialog.** One dialog for all five actions.
- **Document viewer.** Near full screen, with previous and next.
- **Warning, error and success boxes.** Wheat, Clay and Sage tints with a 4px left border.
- **Empty states** sit on the primary "+" pattern, the use DESIGN.md suggests.

## Microcopy and accessibility

Voice, the do and don't table, and date format are in [EXPERIENCE.md#voice-and-microcopy](EXPERIENCE.md#voice-and-microcopy). The keyboard and screen-reader floor is in [EXPERIENCE.md#accessibility-floor](EXPERIENCE.md#accessibility-floor).

- The words are plain and kind, and they name the person: "Why are you declining Sam?" Say "Decline", never "Reject".
- Each action says what is kept: "The church keeps a copy for its records."
- Interviewers see "Only the hiring manager can do that." The audit record stays silent in the message.
- Every control works with the keyboard. Stages reorder with buttons, not drag alone. Meaning is never carried by color alone. Upload results, after-move messages and search counts are announced through a live region.
- Formal WCAG conformance is not claimed. The contrast notes in DESIGN.md apply.

## Mockups and visual references

| File | Shows | Linked from |
|---|---|---|
| [mockups/epic-2-screens.html](mockups/epic-2-screens.html) | Clickable, brand-styled screens: Roles home, role Candidates and Setup tabs with the stage editor, candidate profile (documents, upload states, notes, history, rating), profile with no email and an ended application, the Move menu and reason dialog, add candidate, edit details, close-out, remove document, the document viewer, the four import steps, and search results with snippets. Tick "View as interviewer" to hide what Chad can't do. | Every section of [EXPERIENCE.md](EXPERIENCE.md) |

The mockup uses sample names and data only. Some fills in the mockup are approximate tints of DESIGN.md tokens. EXPERIENCE.md wins on conflict.

## System impact and deferred

For the initiative (there's no `ux-system` yet, so these are logged here for adoption later):

- **Content width.** Data pages use `max-w-6xl` (1152px). The shipped shell's `main` is `max-w-4xl`. Story 1 widens it for Epic 2 pages.
- **Header navigation and search.** A **Roles** link and the search box join the staff header (story 1 adds Roles; story 5 adds search). Later epics reuse this header.
- **Badge, chip, dialog, menu and message-box patterns.** These are the first shared components. E03 to E06 should reuse them rather than restyle.
- **Stable stage identity across setup versions.** To show the newest stage name for applications on older versions (E02-UX-19), each stage needs an identity that carries across setup versions when renamed or reordered. This is a schema matter for Winston's `arch-epic` and story 1, under AD-5. Until it exists, story 1 builds the fallback (E02-UX-19a), so story 1 does not wait.

Deferred past this epic:

- A pipeline board view of the candidate list.
- Bulk actions on the candidate list, such as moving or declining several at once. Close-out is the only bulk decline.
- Filtering history by event type.
- A works-with-minors **Record hire…** gate. E06 owns it, and this epic leaves room for a disabled state with a reason (E02-UX-72).

## Open questions

| Question | Who decides | Needed by | Blocks |
|---|---|---|---|
| Import columns: which export fields map to profile fields, and whether a "Match columns" step is needed (E02-OQ-3) | Hiring manager | Before story 4 | E02-UX-83, E02-UX-89 |
| Whether Assist AI's Advance, Maybe and Pass fill the rating on import (E02-OQ-7); if yes, the review table adds a Rating column | Hiring manager | Before story 4 | E02-UX-84 |
| Stable stage identity across setup versions, to support newest stage names | Winston (`arch-epic`) | Before story 1 if possible; the fallback E02-UX-19a covers it otherwise | E02-UX-19 (not blocking) |
