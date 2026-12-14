---
name: Candidate profiles and notes — experience
status: final
sources:
  - ../epic-candidate-profiles-and-notes.md
  - ../prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md
  - ../tickets/tickets.toml
  - ../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - ../../../../../docs/brand/DESIGN.md
updated: 2026-12-14
---

# Candidate profiles and notes — experience

The behavior contract for Epic 2 screens. Visual tokens come from the parent [DESIGN.md](../../../../../docs/brand/DESIGN.md), read-only. The clickable [Epic 2 screens mockup](mockups/epic-2-screens.html) shows every surface below. Where this file and the mockup disagree, this file wins. Where this file and the epic PRD disagree, the PRD wins.

Rule IDs (`E02-UX-nn`) are stable: story tickets cite them along with the `#section` anchors.

## Foundation

- **Users.** The hiring manager does everything. Admins see what the hiring manager sees (E02-REQ-50). Chad, an interviewer, reads, searches and writes his own notes (E02-REQ-43).
- **Device.** The screens are designed for a laptop first. On a phone you can read every screen, open documents and write a note. Role setup and import are laptop tasks, but they still render on a phone.
- **Reference.** Candidate handling follows BambooHR's applicant tracking: a job list grouped by status, one candidate page, a status menu with a comment, and other applications listed. The differences are the PRD's: stages per role, a required reason on every move, and labeled ratings.
- **Shell.** The shipped staff header and the test-data banner stay. Epic 2 adds a **Roles** link and a header search box to the header (see [Search](#search)). Data pages use a content width of 1152px (`max-w-6xl`) instead of the shell's current `max-w-4xl`.

## Information architecture

| Surface | Route (suggested) | Reached from | Who |
|---|---|---|---|
| [Roles home](#roles-home) | `/` | Sign-in, the header **Roles** link | All staff |
| New role dialog | over `/` | **+ New role** | Hiring manager, admin |
| [Role page: Candidates tab](#role-candidate-list) | `/roles/[roleId]` | A role row | All staff |
| [Role page: Setup tab](#role-page-and-stage-editor) | `/roles/[roleId]/setup` | The Setup tab; a Draft role opens here | All staff (read-only for interviewers) |
| Role status menu, Open-role dialog, close-out dialog | over the role page | **Role status ▾** | Hiring manager, admin |
| [Add candidate dialog](#add-candidate) | over the role page | **+ Add candidate** | Hiring manager, admin |
| [Candidate profile](#candidate-profile) | `/roles/[roleId]/applications/[applicationId]` | A candidate row, a search result, an "other application" link | All staff |
| Move dialog, Edit details dialog, Remove document dialog | over the profile | Profile actions | Hiring manager, admin |
| [Document viewer](#documents) | over the profile | A document name | All staff |
| [Import](#import) | `/roles/[roleId]/import` | **Import CSV** on the role page | Hiring manager, admin |
| [Search results](#search) | `/search?q=…&role=…` | The header search box | All staff |

A profile is the page for **one application**. Details (name, email address, phone, source) belong to the applicant and are shared across that person's applications. Documents, notes, rating, stage and history belong to the application.

## Roles home

Mockup: *Roles (home)*. Covers E02-REQ-01, E02-REQ-03.

- **E02-UX-01 — Grouped by status:** The roles home lists roles in groups: Open, On Hold, Draft, then a collapsed "Filled and closed" group.
- **E02-UX-02 — Role row:** Each row shows the title, the flag badges, the active candidate count, and the date the role opened.
- **E02-UX-03 — Closed rows:** Each Filled or Closed row shows "Emailed attachments: n" (E02-REQ-41).
- **E02-UX-04 — New role:** **+ New role** opens a dialog with a title and the two flag checkboxes. **Create draft** saves the role as Draft and opens its Setup tab (E02-REQ-01, E02-REQ-02).
- **E02-UX-05 — Empty home:** With no roles, the page shows "No roles yet" over the cross pattern, with **+ New role** for the hiring manager.

## Role page and stage editor

Mockup: *Role · setup & stages*. Covers E02-REQ-02 to E02-REQ-06, E02-REQ-08, E02-REQ-09, E02-REQ-46.

- **E02-UX-06 — Role header:** The role header shows the title, a status badge, and one badge for each flag set (Ministerial, Works with minors).
- **E02-UX-07 — Status menu lists allowed changes only:** **Role status ▾** lists only the changes the role status diagram allows from the current status.

  | From | Menu items |
  |---|---|
  | Draft | Open role… |
  | Open | Put on hold · Mark filled… · Close role… |
  | On Hold | Reopen · Close role… |
  | Closed | Reopen… |
  | Filled | No menu |

- **E02-UX-08 — Open a role:** **Open role…** shows a confirmation: "Opening saves these stages as setup version 1. You can still change stages later." (E02-REQ-06)
- **E02-UX-09 — Draft edits save at once:** WHILE a role is Draft, the stage editor saves each add, rename, remove or reorder right away.
- **E02-UX-10 — Edits past Draft are batched:** WHILE a role is past Draft, the stage editor holds changes until the hiring manager selects **Save stages**.
- **E02-UX-11 — Version banner:** WHILE stage changes are unsaved past Draft, the editor shows: "Saving creates setup version n+1. The k candidates already in this role keep version n. New candidates use version n+1." (E02-REQ-08)
- **E02-UX-12 — Stage row:** Each stage row has its position number, an editable name, **↑** and **↓** buttons, and a remove button. Drag to reorder is optional; the buttons are required.
- **E02-UX-13 — Stage in use:** IF the hiring manager removes a stage that holds current-version applications, THEN the editor keeps the stage and shows "Can't remove "Committee review": 2 candidates are in it. Move them first." (E02-REQ-09)
- **E02-UX-14 — Outcomes are not stages:** The editor shows the hint "Hired, Declined and Withdrew are outcomes, not stages."
- **E02-UX-15 — Leaving with unsaved stages:** IF the user leaves the Setup tab with unsaved stage changes, THEN the page asks "Discard your stage changes?"
- **E02-UX-16 — Close-out dialog:** **Mark filled…** and **Close role…** open one dialog. The dialog shows how many open applications it will decline, then asks for a decline reason and the emailed-attachment count (E02-REQ-41, E02-REQ-49).
- **E02-UX-17 — Close-out fields:** The reason is required when at least one application is open. The count is required, a whole number, 0 or more. The dialog does not decline Hired applications.
- **E02-UX-18 — Close-out summary:** After close-out, the role page shows "Filled Dec 14 by Justin · Emailed attachments during this hire: 2 · 8 open applications declined: "Position filled."" (Use "Closed" instead of "Filled" when the role was closed.)
- **E02-UX-19 — Stage identity across versions:** The role page and profile show each stage by its newest name in the current setup version. A stage removed in a later version keeps its own version's name with a small "v1" tag. [Hiring manager decision 2026-12-14; needs stable stage identity across setup versions. See [System impact](ux-epic-candidate-profiles-and-notes.md#system-impact-and-deferred).]
- **E02-UX-19a — Fallback until stage identity exists:** WHILE the data has no stable stage identity across versions, the app shows each application's own version's stage name. A name that differs from the current version gets a "vN" tag. Story 1 builds this fallback and does not wait for `arch-epic`.
- **E02-UX-19b — Role details:** The hiring manager edits the title and flags on the Setup tab at any status except Filled, with **Save details**. The edit does not create a setup version. The server records it as a role change. [Hiring manager decision 2026-12-14: flags are not part of the setup version]
- **E02-UX-19c — Reopen a Closed role:** **Reopen…** on a Closed role asks "Reopen <role>? Applications declined at close-out stay Declined. Reopen them one at a time from their profiles." The role returns to Open.

## Role candidate list

Mockup: *Role · candidates*. Covers E02-REQ-26, E02-REQ-28, E02-REQ-61, E02-REQ-12, E02-REQ-36, E02-REQ-15, E02-REQ-47.

- **E02-UX-20 — Columns:** The list shows Name, Stage, Rating, Docs, Source (Added or Imported) and Added date.
- **E02-UX-21 — Stage column:** For an ended application, the Stage column shows the outcome badge and "at <stage>".
- **E02-UX-22 — No email marker:** WHILE an applicant has no email address, the list shows a ⚠ marker after the name, labeled "No email address" (E02-REQ-15).
- **E02-UX-23 — Stage chips:** Chips above the table filter the list: Active, one chip per stage in the current setup version, older stage names that still hold applications, Ended, and All. Each chip shows its count.
- **E02-UX-24 — Default view:** The list opens on the Active chip. The Active chip hides Declined, Withdrew and Hired applications. [Hiring manager decision 2026-12-14]
- **E02-UX-25 — Sorting:** Every column header sorts. The default sort is stage order, then rating.
- **E02-UX-26 — Rating order:** Rating sorts Top candidate, Strong, Maybe, Not a fit, then no rating (story 3 assumption).
- **E02-UX-27 — Docs column:** The Docs column shows the count of documents that have not been removed (E02-REQ-61).
- **E02-UX-28 — Add only where allowed:** **+ Add candidate** appears only on Open and On Hold roles (E02-REQ-47).
- **E02-UX-28a — Import past Draft:** **Import CSV** appears on every role past Draft, including Filled and Closed roles, for past searches (E02-REQ-33).
- **E02-UX-29 — Draft notice:** On a Draft role, the Candidates tab shows "Open the role to add candidates" and links to Setup.
- **E02-UX-30 — Empty open role:** On an open role with no applications, the list shows "No candidates yet", with **+ Add candidate** and **Import CSV**.

## Candidate profile

Mockups: *Candidate profile*, *Profile · no email*. Covers E02-REQ-12, E02-REQ-14, E02-REQ-15, E02-REQ-28, E02-REQ-51, E02-REQ-52.

- **E02-UX-31 — Layout:** The profile has a header card and two columns below it. The left column holds Details, Documents and Other applications. The right column holds Notes, then History. On a phone, the columns stack in this order: header, Notes, Documents, Details, Other applications, History. [Hiring manager decision 2026-12-14]
- **E02-UX-32 — Header card:** The header card shows the name, the current stage, the source badge (Added or Imported), the setup version, the date added, the rating control and the **Move ▾** menu.
- **E02-UX-33 — Ended header:** For an ended application, the header shows the outcome badge, "at <stage> · <date> by <actor>", and the reason.
- **E02-UX-34 — No email warning:** WHILE the applicant has no email address, a Wheat warning sits above the header card: "No email address. Jordan can't get messages from the dashboard, and we can't check whether Jordan already applied for another role." It ends with an **Add email address** link for the hiring manager (E02-REQ-15).
- **E02-UX-35 — Details card:** The Details card shows email address, phone and source. **Edit** opens a dialog with the note "Changes apply to every application for this person." (E02-REQ-51)
- **E02-UX-36 — Email conflict:** IF an edited email address belongs to another applicant, THEN the dialog keeps the edit unsaved. It shows "This email address belongs to <name>." with a link to that person (E02-REQ-52).
- **E02-UX-37 — Other applications:** The Other applications card lists each other application: role link, stage or outcome badge, and month and year. The card is hidden when there are none (E02-REQ-14).

## Documents

Mockup: *Candidate profile* (Documents card, upload states, viewer). Covers E02-REQ-11, E02-REQ-16 to E02-REQ-20, E02-REQ-45, E02-REQ-53, E02-REQ-59, E02-REQ-60.

- **E02-UX-38 — Document row:** Each document row shows the file name as a link, its size, the upload date, **Download**, and **Remove** for the hiring manager.
- **E02-UX-39 — Not searchable badge:** IF a document is marked not searchable, THEN its row shows a "Not searchable" badge (E02-REQ-45).
- **E02-UX-39a — Badge explanation:** The badge shows "We couldn't read text in this file, so search won't find words in it." on hover, keyboard focus and tap.
- **E02-UX-40 — Upload:** The Documents card is a drop target, and **Upload** opens a file picker that accepts several files. The hint line reads "PDF, Word, text, JPEG or PNG · up to 25 MB each".
- **E02-UX-41 — Upload progress:** Each file in an upload shows its own row with "Uploading… n%". It becomes a normal document row when stored (E02-REQ-17).
- **E02-UX-42 — Refused files:** IF any file is refused, THEN the card shows one error that lists each refused file and its cause. The error stays until dismissed. The other files attach (E02-REQ-20, E02-REQ-60).
- **E02-UX-43 — Storage failure:** IF file storage refuses an upload, THEN the card shows "Upload failed. File storage didn't accept the files, so nothing was saved. Try again in a few minutes." (E02-REQ-59)
- **E02-UX-44 — Viewer:** Selecting a PDF or image name opens the document viewer over the page. It shows the file name, "n of m", **←** and **→** to step between documents, **Download** and **Close** (E02-REQ-18).
- **E02-UX-45 — Viewer keys:** In the viewer, Esc closes it and the arrow keys change documents. Focus returns to the document name on close.
- **E02-UX-46 — Word and text files:** Selecting a Word or plain-text name opens the viewer with "Preview isn't available for this file type." and **Download**. [Hiring manager decision 2026-12-14: plain text downloads, as the PRD names only PDF and image]
- **E02-UX-47 — Download:** **Download** asks the server for a 5-minute link and starts the download at once. The page never shows the link (E02-REQ-19, AD-6).
- **E02-UX-48 — Expired link:** IF a download link expires, THEN the storage service refuses it. The app adds no page of its own. The user selects **Download** on the profile again to get a new link.
- **E02-UX-49 — Remove:** **Remove** asks "Remove <file>? It disappears from <name>'s profile and the document count. The church keeps a copy for its records, and the history shows the removal." (E02-REQ-53)
- **E02-UX-50 — Resume on the add form:** A resume chosen on the add candidate form becomes the first document on the new application (E02-REQ-11, story 2).
- **E02-UX-51 — No documents:** With no documents, the card shows the drop target with "No documents yet." For interviewers it shows "No documents yet." only.

## Notes, rating and history

Mockup: *Candidate profile* (header rating, Notes card, History card). Covers E02-REQ-21 to E02-REQ-26, E02-REQ-32.

- **E02-UX-52 — Note composer:** The Notes card starts with a text box ("Write a note for the team…") and **Save note**. **Save note** is disabled while the box is empty.
- **E02-UX-53 — Note list:** Notes list newest first. Each note shows the author ("You" for the signed-in user), the date and time, "edited <date>" when edited, and the text with its line breaks kept.
- **E02-UX-54 — Edit own note:** An **Edit** link appears only on the signed-in user's own notes. Editing replaces the text in place, with **Save** and **Cancel** (E02-REQ-23, E02-REQ-24).
- **E02-UX-55 — No delete:** Notes have no delete action (PRD rules table).
- **E02-UX-56 — Unsaved note:** IF the user leaves the profile with text in the composer or an open edit, THEN the page asks "Discard your unsaved note?"
- **E02-UX-57 — Rating control:** For the hiring manager, the header shows four buttons: Top candidate, Strong, Maybe, Not a fit. One click sets the rating and saves it.
- **E02-UX-58 — Clear rating:** A **Clear** link returns the application to no rating. The history records "cleared rating (was Maybe)". [Hiring manager decision 2026-12-14]
- **E02-UX-59 — Rating read-only:** For interviewers, the rating shows as a badge with "set by the hiring manager", or "No rating".
- **E02-UX-60 — Rating badges:** Top candidate is a filled Terracotta badge. Strong, Maybe and Not a fit are outlined badges in Sage, Wheat and a 60% Charcoal tint. Clay stays reserved for Declined.
- **E02-UX-61 — History list:** History lists events newest first. Each event shows the date and time, the actor, the action, and any reason as a quote (E02-REQ-32).
- **E02-UX-62 — History events:** History includes these events: added or imported, stage moves, declines, withdrawals, hires, reopens, uploads, removals, notes written, notes edited, and rating set or cleared.
- **E02-UX-63 — Note text in history:** A note event says "wrote a note" or "edited a note". It does not repeat the note text.
- **E02-UX-64 — Long history:** History shows the newest 20 events and a **Show all** button.

## Moves and outcomes

Mockup: *Candidate profile* → **Move ▾**; *Profile · no email* → **Reopen…**. Covers E02-REQ-27 to E02-REQ-31, E02-REQ-48, E02-REQ-54 to E02-REQ-56.

- **E02-UX-65 — Move menu:** For an active application, **Move ▾** lists the stages of the application's own setup version under "Move to stage". The current stage is shown but cannot be selected.
- **E02-UX-66 — End items:** Below a divider, "End application" lists **Decline…**, **Withdrew…** and **Record hire…**.
- **E02-UX-67 — Older version hint:** WHILE an application is on an older setup version, the menu ends with "On setup version n. Stages added later aren't available." [Follows AD-5 and the PRD: existing applications keep their version]
- **E02-UX-68 — One reason dialog:** Every menu item opens the same dialog: a title, "<name> · from <stage>", a required **Reason** box, **Cancel** and a verb button.

  | Item | Dialog title | Reason placeholder | Button |
  |---|---|---|---|
  | A stage | Move to <stage> | Why move <name> to <stage>? | Move |
  | Decline… | Decline <name> | Why are you declining <name>? | Decline |
  | Withdrew… | Record withdrawal | What reason did <name> give? | Record withdrawal |
  | Record hire… | Record hire | Why is <name> the hire? (for example, the consistory vote) | Record hire |
  | Reopen… | Reopen application | Why are you reopening? (for example, declined by mistake) | Reopen |

- **E02-UX-69 — Reason required:** The verb button stays disabled until the reason has at least one non-space character.
- **E02-UX-70 — After a move:** After the server accepts, the dialog closes. The header shows the new stage or outcome, the history shows the event at the top, and a short "Moved to <stage>" message appears for 4 seconds.
- **E02-UX-71 — Ended applications:** WHILE an application is Declined or Withdrew, the header shows **Reopen…** in place of **Move ▾**. A Hired application has neither (E02-REQ-54, E02-REQ-55).
- **E02-UX-71a — Reopen only in a live role:** The header shows **Reopen…** only while the role is Open or On Hold. [Hiring manager decision 2026-12-14]
- **E02-UX-72 — Hire gate placeholder:** E06 owns the works-with-minors hire gate. E06 adds a disabled **Record hire…** menu item with a one-line reason under it.

## Add candidate

Mockup: *Role · candidates* → **+ Add candidate**. Covers E02-REQ-10 to E02-REQ-13, E02-REQ-40, E02-REQ-47.

- **E02-UX-73 — Add form:** The dialog title is "Add a candidate to <role>". Fields, in order: Name (required), Email address, Phone, Source, Resume.
- **E02-UX-74 — Source field:** Source is free text with the suggestions Referral, Church website and Job board.
- **E02-UX-75 — Email hint:** The email field's hint says "Without one, the candidate can't get messages."
- **E02-UX-76 — Same person:** WHEN the entered email address matches an existing applicant, the dialog shows before saving: "Same person: <name> also applied for <role>. This application will be linked to <name>'s record." (E02-REQ-13)
- **E02-UX-77 — Duplicate in the role:** IF the email address already has an application for this role, THEN the app opens that profile. The profile shows the message "<name> already has an application for <role>." (E02-REQ-40)
- **E02-UX-78 — After adding:** After **Add candidate**, the app opens the new profile at the role's first stage with the Added badge (E02-REQ-12).

## Import

Mockup: *Import*. Covers E02-REQ-33 to E02-REQ-36, E02-REQ-57, E02-REQ-58, E02-REQ-07.

The import is a four-step page: **1 Choose file → 2 Match stages → 3 Review → 4 Done.** Nothing is saved before step 4.

- **E02-UX-79 — Step 1, choose a file:** Step 1 accepts one CSV file by drop or picker. The hint says "Nothing is saved until you confirm on the last step."
- **E02-UX-80 — Not a CSV:** IF the file is not a CSV or can't be read, THEN step 1 shows "“<file>” isn't a CSV file. Export as CSV and try again."
- **E02-UX-81 — Step 2, match stages:** Step 2 lists each distinct stage name in the file with its row count. Each name has a menu of the role's current stages, plus "Don't import these rows" (E02-REQ-57).
- **E02-UX-82 — Name matches pre-selected:** The importer pre-selects a role stage when its name matches the file stage, ignoring case. Every other menu starts empty and must be chosen.
- **E02-UX-82a — Match outcomes:** WHEN the file has an outcome column, step 2 also matches each distinct outcome value to Declined, Withdrew, Hired or "No outcome", in the same table style (E02-REQ-36). [Pending E02-OQ-3]
- **E02-UX-83 — No stage column:** Step 2 is skipped when the file names no stages. Those rows go to the role's first stage. [ASSUMPTION; pending E02-OQ-3]
- **E02-UX-84 — Step 3, review:** Step 3 shows three chips with counts: Will create, Linked to an existing person, Skipped. Under each chip is a table of row number, name, email address, stage, outcome and note (E02-REQ-34).
- **E02-UX-85 — Skip causes:** Each skipped row states its cause: "no name", "stage “<name>” not matched", or "already in this role" (E02-REQ-35, E02-REQ-58).
- **E02-UX-86 — Linked rows:** A linked row shows a "Same person" badge and the person's other role (E02-REQ-58).
- **E02-UX-87 — Confirm:** The confirm button says "Import n candidates", where n is the Will create count plus the Linked count. **Back** returns to step 2 with the choices kept. **Cancel import** returns to the role and saves nothing.
- **E02-UX-88 — Step 4, done:** Step 4 shows "n candidates imported into <role>, marked Imported. k rows skipped." with a link to the candidate list (E02-REQ-36).
- **E02-UX-89 — Column fields pending:** Which export columns map to profile fields is open (E02-OQ-3). If the export varies, a "Match columns" step goes between steps 1 and 2 in the same style as step 2.

## Search

Mockup: *Search*. Covers E02-REQ-37 to E02-REQ-39, E02-REQ-45.

- **E02-UX-90 — Header search:** Every staff page has a search box in the header ("Search candidates, notes, documents…"). Enter opens the results page.
- **E02-UX-91 — Minimum length:** The search runs for 2 or more characters. A shorter query shows "Type at least 2 characters."
- **E02-UX-92 — Role limit:** The results page has an "In" menu: All roles (the default) or one role. Changing it reruns the search (E02-REQ-38).
- **E02-UX-93 — Result:** Each result is one application: the name as a link to the profile, the role, and the stage or outcome.
- **E02-UX-94 — Snippets:** Under each result, one line per match source names the source and shows about 12 words around the match with the term highlighted: "In Resume.pdf", "In a note by Chad", "In name" or "In email". [Hiring manager decision 2026-12-14]
- **E02-UX-95 — Same results for everyone:** Interviewers get the same results and snippets as the hiring manager (E02-REQ-37).
- **E02-UX-96 — No results:** With no results, the page shows "Nothing matched "<query>"" and "Search looks at names, email addresses, notes and document text. Photos and some scans can't be searched."
- **E02-UX-97 — Removed documents:** Search never matches text in removed documents (story 5).

## Component patterns

All tokens come from the parent DESIGN.md. Epic 2 adds no new colors.

| Component | Behavior |
|---|---|
| Status badge (role) | Open is a filled Sage badge, On Hold filled Wheat, Draft dashed outline, Filled filled Charcoal, Closed plain outline. Sans semibold 12px, sentence case (DESIGN.md: App typography). |
| Outcome badge | Declined is Clay tint, Withdrew Seafoam tint, Hired filled Sage. |
| Rating badge | See E02-UX-60. |
| Tabs | Role page only: Candidates and Setup. The selected tab has a 3px Terracotta underline. |
| Saved message | Bottom-center, Charcoal fill, white text, 4 seconds, announced politely (E02-UX-100a). |
| Tooltip | Shows on hover, keyboard focus and tap; plain text only. |
| Source badge | Added or Imported, on Porcelain with an Alabaster border. |
| Flag badge | Espresso outline. |
| Chip filter | Pill buttons with a count in tabular figures. The selected chip is filled Charcoal. One chip is selected at a time. |
| Segmented rating control | Four buttons in one Charcoal outline. The selected button is filled Terracotta with white bold text. |
| Menu | Opens under its button, closes on Esc or an outside click, moves with the arrow keys, and has section labels in the label style (sans semibold 13px, Espresso). |
| Dialog | Centered, 520px wide, with the title in bold sans. Cancel is a text button, and the verb button is primary Terracotta. |
| Document viewer | 1000px by 88% of the viewport, with a top bar and a scrolling page area. |
| Warning, error and success boxes | A tinted fill with a 4px left border: Wheat for warning, Clay for error, Sage for success. |
| Cross pattern | The primary "+" pattern sits behind empty states only. |

## State patterns

| Surface | Cold load | Empty | Error | Permission |
|---|---|---|---|---|
| Roles home | Skeleton rows | "No roles yet" (E02-UX-05) | "Couldn't load roles. Reload the page." | Interviewer: no **+ New role** |
| Role page | Skeleton header and table | "No candidates yet" (E02-UX-30) | Same pattern | Interviewer: no status menu, Add, Import or stage editing; Setup is read-only. Add shows on Open and On Hold only; Import on every role past Draft |
| Profile | Skeleton cards | Empty cards say "No documents yet", "No notes yet" | Same pattern | See [Permission patterns](#permission-patterns) |
| Viewer | A spinner in the page area | — | "Couldn't open this document. Try Download." | — |
| Import | Step by step | — | E02-UX-80; a failed save at step 4 keeps step 3 and shows "Nothing was imported. Try again." | Interviewer: route refused |
| Search | Skeleton results | E02-UX-96 | "Search isn't working right now. Try again." | — |

- **E02-UX-98 — Saving state:** WHILE a save is in progress, the acting button shows its verb with "…" and stays disabled.
- **E02-UX-99 — Failed save:** IF a save fails for a network reason, THEN the form keeps the typed text and shows "Couldn't save. Check your connection and try again." There is no offline mode.
- **E02-UX-100 — Stale page:** IF the server refuses a change because the record changed (for example, a stage removed or an application ended), THEN the app shows the server's message. The app then reloads the card that holds the changed record.
- **E02-UX-100a — Saved message:** WHEN the server accepts a save from a dialog or form, the app shows a short message for 4 seconds that names the result (for example, "Note saved", "3 documents uploaded", "Rating set").
- **E02-UX-101 — Not found:** IF a role or application is not found, THEN the app shows "This candidate isn't available." with a link to Roles.

## Permission patterns

- **E02-UX-102 — Hide what you can't do:** Interviewers see no controls they can't use: **Move ▾**, **Reopen…**, the rating buttons, Upload, the drop target, Remove, **Edit** details, **+ Add candidate**, **Import CSV**, **Role status ▾**, stage editing and **+ New role** (E02-REQ-43).
- **E02-UX-103 — Interviewer controls:** Interviewers keep the note composer, **Edit** on their own notes, Download, the viewer and search.
- **E02-UX-104 — Refused for permission:** IF the server refuses an action for lack of permission, THEN the app shows "Only the hiring manager can do that." The server records the refusal. The message does not mention the record. Refusals for other causes follow E02-UX-100.
- **E02-UX-105 — Admins:** Admins see exactly what the hiring manager sees (E02-REQ-50).

## Voice and microcopy

- Plain and kind. Candidates are people the church may serve with, so labels never sound like a funnel. Say "Decline", not "Reject"; say "Not a fit", not "Bad".
- Name the person: "Why are you declining Sam?", not "Enter decline reason".
- Say what happens and what is kept: "The church keeps a copy for its records."
- Errors say what went wrong and what to do next, in one or two sentences. No error codes.
- Sentence case everywhere. Only the page title (h1) is uppercase. Type follows DESIGN.md "App typography (staff app)": the sans only, no serif, no mono, no italic.
- Dates: "Dec 9, 4:12 PM" in the church's time zone. Add the year when it isn't the current year.

| Do | Don't |
|---|---|
| "Can't remove "Committee review": 2 candidates are in it. Move them first." | "Error: stage has dependent applications." |
| "No email address. Jordan can't get messages from the dashboard." | "Missing email!" |
| "Saving creates setup version 3. The 9 candidates already here keep version 2." | "Versioning will be applied." |
| "Only the hiring manager can do that." | "403 Forbidden. This incident has been logged." |

## Accessibility floor

The parent DESIGN.md sets the contrast notes. This epic applies them and adds the following:

- Every control works with the keyboard. Menus and dialogs trap focus and close on Esc. Focus returns to the control that opened them.
- Stage reordering has **↑** and **↓** buttons, so it never needs a drag.
- Terracotta stays for large or bold text, fills and borders. Body text and snippets stay Charcoal.
- Badges carry their meaning in words, never in color alone. The ⚠ marker has a text label.
- The upload progress, the refused-files error, the after-move message and the search result count each announce through a polite live region.
- The rating control is a radio group, and the stage chips are a group of toggle buttons with `aria-pressed`.

## Responsive

- Below 760px wide: the profile columns stack (E02-UX-31), and the candidate table hides Source and Added. The header search box takes a full row.
- The table rows become name and stage on line 1, and rating and document count on line 2. [ASSUMPTION: builder may keep a horizontally scrolling table if simpler]
- On a phone, the document viewer fills the screen.

## Key flows

The journeys are the PRD's. This file adds the screen path for each.

### E02-UJ-1 — The hiring manager opens a role with its own stages

Roles home → **+ New role** ("Youth Pastor", both flags) → Setup tab (Draft: rename Interview, add Reference check; each change saves) → **Role status ▾ → Open role…** (setup version 1) → later, add a stage (version banner) → **Save stages** (version 2) → **Put on hold** → **Reopen** → after the vote, record Sam's hire on the profile → **Mark filled…** (decline reason and count) → summary on the role page.
**Climax:** the close-out dialog shows "8 open applications will be declined" before anything changes.
**Failure:** removing a stage in use → E02-UX-13.

### E02-UJ-2 — The hiring manager adds a candidate by hand

Role page → **+ Add candidate** → enter Sam with email and Referral → "Same person" note (Worship Leader) → **Add candidate** → profile (Added, first stage, Other applications lists Worship Leader).
**Failure:** adding Sam again → "already has an application" → that profile opens. A candidate with no email → warning banner → **Add email address** → banner gone. An email that belongs to another person → E02-UX-36.

### E02-UJ-3 — Every document for the hire lives in the profile

Profile → drop three files and a 60 MB file → three rows finish, one error names the 60 MB file → select Resume.pdf → viewer → Esc → Chad selects **Download** on the reference letter → a duplicate's **Remove** → confirm → the count on the role list drops.
**Failure:** storage down → E02-UX-43, nothing saved.

### E02-UJ-4 — The hiring manager and Chad keep notes and mark the top candidates

Chad opens the profile → writes a note → edits his note. The hiring manager reads it, adds a note, and clicks **Top candidate** → the role list sorted by Rating shows Sam first.
**Climax:** the list re-sorts with Sam first.
**Permission:** Chad sees no rating buttons and no Edit on the hiring manager's note.

### E02-UJ-5 — The hiring manager moves candidates through stages and declines with a reason

Profile → **Move ▾ → Committee review** → reason → **Move**. Another profile → **Decline…** → reason → the header shows Declined, and **Reopen…** replaces Move → **Reopen…** → reason. A third → **Withdrew…** → reason. History shows each event with who and when.
**Climax:** the reason appears as a quote at the top of the history.
**Failure:** an empty reason keeps the verb button disabled; a refused move follows E02-UX-100.

### E02-UJ-6 — The hiring manager brings in hires already under way

Role page → **Import CSV** → step 1, the file → step 2, match "Questionnaire sent" and "Video intro received" → step 3, review (create, linked, skipped with causes) → **Import 11 candidates** → step 4 → the list shows Imported badges.
**Failure:** cancel at any step → nothing saved.

### E02-UJ-7 — The hiring manager finds a candidate by what a document says

Upload a scanned letter and a certificate photo → the photo row shows "Not searchable" → header search "Spanish" → results across roles with "In Resume.pdf: …fluent in Spanish…" → the result opens the profile. Chad runs the same search and gets the same results.
**Climax:** the snippet shows the scanned letter's words.
**Failure:** no results → E02-UX-96; a photo's words never match.

## Requirement map

| Requirement | Where |
|---|---|
| E02-REQ-01, 02 | [Roles home](#roles-home), [Role page](#role-page-and-stage-editor) |
| E02-REQ-03, 46 | E02-UX-06, E02-UX-07 |
| E02-REQ-04, 05, 06, 08, 09 | E02-UX-08 to E02-UX-15, E02-UX-19 |
| E02-REQ-07 | Non-UI (server links the version); shown as "Setup version n" on the profile (E02-UX-32) |
| E02-REQ-10, 11, 12, 13, 40, 47 | [Add candidate](#add-candidate), E02-UX-28 |
| E02-REQ-02 (editing) | E02-UX-19b |
| E02-REQ-14, 15, 51, 52 | [Candidate profile](#candidate-profile), E02-UX-22 |
| E02-REQ-16 to 20, 53, 59, 60, 61 | [Documents](#documents), E02-UX-27 |
| E02-REQ-21 to 26, 32 | [Notes, rating and history](#notes-rating-and-history), E02-UX-25, E02-UX-26 |
| E02-REQ-27 to 31, 48, 54, 55, 56 | [Moves and outcomes](#moves-and-outcomes) |
| E02-REQ-49, 41 | E02-UX-16 to E02-UX-18, E02-UX-03 |
| E02-REQ-33 to 36, 57, 58 | [Import](#import), E02-UX-28a |
| E02-REQ-37, 38, 39 | [Search](#search) |
| E02-REQ-44 | Non-UI (text extraction, story 5); its result shows through E02-UX-39 |
| E02-REQ-45 | E02-UX-39, E02-UX-96 |
| E02-REQ-42 | Non-UI (data access layer, every story) |
| E02-REQ-43, 50 | [Permission patterns](#permission-patterns) |
