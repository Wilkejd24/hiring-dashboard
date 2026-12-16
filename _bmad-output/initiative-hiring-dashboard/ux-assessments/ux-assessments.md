---
title: "Assessments: friendlier input — review and design"
status: "built in this PR (2026-12-16)"
---

# Assessments: review and design

The hiring manager (verbatim, via BMad HQ): *"I'd like the make the assessments input part of the application more visually appealing."*

This covers the optional assessments section of the public apply form (`/jobs/<id>`), the assessments step on the applicant's page (`/my`), and the staff "Record result" dialog. All three share `app/(apply)/assessment-fields.tsx`.

## Review of the old version (`screenshots/before-*`)

- Five bare rows with only a name. Nothing said what each assessment is, or that it's quick.
- When opened, every field was a dropdown starting at "—". Enneagram wing offered all nine numbers, though only two are valid. DISC used two long dropdowns.
- Notes and a native file input sat in every section. On a phone, opening two sections filled about three screens.
- Nothing showed which assessments were filled in once a section was closed.
- Mistakes surfaced only after submitting (a wing that isn't next to the type, the same DISC style twice, a Working Genius type in two groups, a theme picked twice).

## The design (`screenshots/after-*`)

- **A card per assessment:** a tinted badge (DESIGN.md avatar tints), the name, and a one-line "what this is". Once filled in, that line becomes a summary ("Type 4, wing 5", "I / S", "Geniuses: Wonder, Invention") with a green **Added** chip. Empty cards show **Add**.
- **Enneagram:** type as nine number chips (5 + 4 on phones, 9 in a row on wider screens). The wing offers only the two adjacent types, shown as "4w3 / 4w5", plus None.
- **DISC:** four large chips (letter plus word) for the primary style. The secondary uses the same chips, waits for the primary and can't repeat it. "Clear secondary style" is available.
- **Working Genius:** each group (geniuses, competencies, frustrations) is six chips; pick up to two, with "N of 2 chosen" shown. A type already used in another group is greyed out, and its name says why.
- **CliftonStrengths:** five numbered rows. A theme chosen in one row leaves the others, and each number badge turns accent when its row is filled.
- **Other:** name (with an example placeholder) and result, as before.
- **Upload:** a shaded "Result file" box, "Or upload your report", plus Notes. Each card has "Clear <name>" once anything is filled in.
- Section intro: "Taken any of these? Add your results to help us get to know you. Skip any you haven't taken."

## Decisions

| # | Decision | Why |
|---|---|---|
| A1 | **No data change, no migration.** The field names (`a_<key>_<field>`), server checks and stored shapes are unchanged. The one difference: Working Genius checkboxes post one numbered slot per type (`_1`..`_6`); the server already reads any numbered slot and keeps at most two. | HQ: don't change stored data unless needed. |
| A2 | The pickers offer only values the server accepts, so applicants don't hit server errors. Server checks stay the source of truth. | Fewer refusals on a phone. |
| A3 | No "take the test" links. | Each assessment has paid and free versions from different vendors. Choosing one for applicants is the church's call. Easy to add later. |
| A4 | Drafts on `/my` are passed to the fields as their starting values (instead of being written into the DOM), and values that only the old form allowed are dropped on load (a non-adjacent wing, the same DISC style twice, a repeated theme). | Controlled chips need their state from the start. |
| A5 | The staff Record dialog uses the same pickers. | One component (AD-E4-6). |

## Checks

- e2e: `tests/e2e/assessments-ui.spec.ts` (new) runs at 1280 and 390. It covers the pickers' limits, Added summaries, Clear, axe with no serious issues, a refused submit opening its card, and a phone submission storing `{type: 9, wing: 1}`, `{primary: "S", secondary: "C"}`, `{geniuses: [...]}`, `{themes: ["Strategic"]}`. `tests/e2e/steps.spec.ts` was updated for the chips.
- Reviews: one edge-case review and one security pass (no security issues). The fixes are in this PR: Clear per assessment, the draft saved after Clear, old-draft cleanup, "Other" counting only with a name, wing names matching their visible text, and draft values read as text only.

## Follow-up: Notes removed for applicants (2026-12-16)

The hiring manager (verbatim, via BMad HQ): *"remove notes form the assessments on the application page."* Applicants no longer see the Notes field on any assessment card, on `/jobs/<id>` or `/my`. The staff Record dialog keeps it. There's no data change: `notes` is still stored and shown for results staff record. A note in an old `/my` draft is neither shown nor sent. The server's message for an incomplete "Other" now reads "Add the result or a file for this assessment."
