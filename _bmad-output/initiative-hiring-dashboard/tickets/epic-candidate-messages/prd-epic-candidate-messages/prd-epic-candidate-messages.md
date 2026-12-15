---
title: "Candidate messages"
template: prd-epic
version: 1.0.0
status: final
created: "2026-12-15"
updated: "2026-12-15"
sources:
  - ../epic-candidate-messages.md
  - ../../../prd-hiring-dashboard/prd-hiring-dashboard.md
  - ../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - ../../epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md
  - ../../epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md
  - ../../../../../docs/brand/DESIGN.md
---

# Candidate messages

Lean PRD (John, headless). Decisions marked **HM-Qn** were decided by the hiring manager on 2026-12-15 (the recommended answers, relayed by BMad HQ).

## Table of Contents

- [Context](#context)
- [Decisions](#decisions)
- [Journeys](#journeys)
- [Requirements](#requirements) — E05-REQ-01 to E05-REQ-40
- [Rules, edge cases and failure modes](#rules-edge-cases-and-failure-modes)
- [Instrumentation](#instrumentation)
- [Seams](#seams)
- [Changes to the parent](#changes-to-the-parent)
- [Chunky story slice map](#chunky-story-slice-map)
- [Open questions](#open-questions)

## Context

- **Parent:** [Hiring dashboard PRD](../../../prd-hiring-dashboard/prd-hiring-dashboard.md), Epic map E05.
- **Objective:** the hiring manager sends updates and decisions from editable templates; the app flags open candidates with no contact for 14 days.
- **Owns:** Candidate messages (CAP-7).
- **Moves:** Acknowledged (OKR-1, with E04's acknowledgment) and Closed loop (OKR-2). Epic bar: every candidate in a closed hire got a decision message.
- **Binding invariants:** Nobody left hanging (INV-5), Applicant sees own only (INV-8: a message goes only to the application's own person), Every access recorded (INV-9).
- **Needs:** Epic 2's profile, outcomes and close-out (built). Resend sending path from Epic 1 (built).

## Decisions

| # | Decision | Source |
|---|---|---|
| D1 | Every message is previewed filled-in and editable, then sent by a person. Nothing is sent automatically by this epic. | HM-Q1 |
| D2 | Reply-To is the sending staff member's own email address. No copy is sent to them. | HM-Q2, AD-7 |
| D3 | The full subject and body of each message is kept on the application; E06 purges it with the application. | HM-Q3, AD-7 |
| D4 | One shared template set, editable by hiring managers and admins. Fill-ins: `{first name}`, `{full name}`, `{role title}`, `{sender name}`. Five starters: Application update, Next step, Not moving forward, Position filled, Welcome aboard. | HM-Q4 |
| D5 | After a role is Filled or Closed, one screen sends a decision message to every candidate who still needs one, each listed, one template, editable. | HM-Q5 |
| D11 | The decision batch runs one outcome at a time (Declined or Hired), starting from "Not moving forward" or "Welcome aboard"; the profile prompt after a decline or hire starts from the same templates. Confirmed by the hiring manager 2026-12-15 (retro Q1). | 5.4 review; HM |
| D12 | The person who logged a contact, or an admin, can correct its date or its decision tick, with a required reason; History keeps the old and new values. Admins are included so a mistake can be fixed after that person leaves. | HM, 2026-12-15 (retro Q2) |
| D6 | No-contact flag: an open application with no contact for 14 calendar days, counted from the later of applying (created) and its last contact. A "Log contact" records a call or an outside email and resets the clock. | HM-Q6, PRD OQ-7 |
| D7 | Interviewers see messages and logged contacts on a profile; only `message.send` (hiring manager, admin) sends, logs contact or edits templates. | HM-Q7 |
| D8 | A logged contact can be marked "This was the decision"; it counts as told for OKR-2. | HM-Q8 |
| D9 | Withdrew applications need no decision message; they are left out of the count. | HM-Q9 |
| D10 | Candidate email sends from the church's verified Resend domain `mail.ccconbell.com` (verified 2026-12-08). `EMAIL_FROM` must use an address at that domain; with Resend's test sender, sends to anyone but the account owner fail and are recorded as Failed. | Arch spine open question "Email domain" (resolved 2026-12-15) |

## Journeys

- **E05-UJ-1 — Send an update.** Profile → Messages card → **Send message** → choose a template → subject and body appear filled in → edit → **Send** → the message shows on the card as Sent (or Failed, with **Try again**) and in the history.
- **E05-UJ-2 — Keep templates.** Templates page → edit a template's name, kind (update or decision), subject and body → save; retire a template it no longer uses.
- **E05-UJ-3 — Nobody left hanging.** Roles home shows "3 candidates waiting 14+ days"; the role's candidate list flags each one with days since contact; the hiring manager sends a message or logs a call.
- **E05-UJ-4 — Close the loop.** Role marked Filled or Closed → role page shows "Decision messages: 2 of 7 told" with **Send decision messages** → one screen lists each candidate who still needs one, with a template, editable text and a tick per candidate → **Send to n** → each row shows Sent or Failed.

## Requirements

**Sending (S1)**

- **E05-REQ-01 — Send from a profile:** The hiring dashboard shall let the hiring manager send an email message to the applicant of one application from its profile.
- **E05-REQ-02 — Start from a template:** WHEN the hiring manager chooses a template, the hiring dashboard shall fill the subject and body with the template's text and its fill-ins replaced.
- **E05-REQ-03 — Edit before sending:** The hiring dashboard shall let the hiring manager edit the subject and body before sending.
- **E05-REQ-04 — Unfilled fill-in:** IF the subject or body still holds a `{…}` fill-in at send, THEN the hiring dashboard shall refuse the send and name the fill-in.
- **E05-REQ-05 — Limits:** The hiring dashboard shall require a subject of 1–200 characters and a body of 1–10,000 characters.
- **E05-REQ-06 — Only the applicant:** The hiring dashboard shall send a message only to the email address of the application's own person, read at send time.
- **E05-REQ-07 — No email address:** IF the applicant has no email address, THEN the hiring dashboard shall offer no send and say why.
- **E05-REQ-08 — Reply-To:** The hiring dashboard shall set each message's Reply-To to the sending user's email address.
- **E05-REQ-09 — Every message is a record:** WHEN the hiring manager sends a message, the hiring dashboard shall record the message with its recipient address, subject, body, kind, template, sender, time and status before handing it to the email service.
- **E05-REQ-10 — Status:** The hiring dashboard shall keep each message's status as Sending, Sent or Failed.
- **E05-REQ-11 — Failed send:** IF the email service refuses or does not answer, THEN the hiring dashboard shall mark the message Failed and show **Try again**.
- **E05-REQ-12 — Try again:** WHEN the hiring manager retries a Failed message, the hiring dashboard shall send the same recorded message again, at most once per message delivered by the email service.
- **E05-REQ-13 — Messages on the profile:** The hiring dashboard shall show every message on an application, newest first, with kind, subject, status, sender and time, and its full text on request.
- **E05-REQ-14 — History:** WHEN a message is sent or fails, the hiring dashboard shall add a history entry to the application, without the message text.
- **E05-REQ-15 — Message kind:** The hiring dashboard shall record each message as an update or a decision, taken from its template and changeable before sending.
- **E05-REQ-16 — Starter templates:** The hiring dashboard shall start with the five starter templates in D4.
- **E05-REQ-17 — Branded email:** The hiring dashboard shall send each message as plain text and as HTML in the church's brand, with the body's line breaks kept and no link or markup from the body interpreted.

**Templates (S2)**

- **E05-REQ-18 — Edit templates:** The hiring dashboard shall let the hiring manager create and edit templates: name, kind, subject and body.
- **E05-REQ-19 — Retire, not delete:** The hiring dashboard shall let the hiring manager retire and restore a template, and offer no delete.
- **E05-REQ-20 — Retired templates:** The hiring dashboard shall offer only active templates when sending, and keep sent messages' text unchanged when a template changes.
- **E05-REQ-21 — Fill-ins listed:** The hiring dashboard shall list the allowed fill-ins beside the template editor.
- **E05-REQ-22 — Unknown fill-in:** IF a template holds a `{…}` that is not an allowed fill-in, THEN the hiring dashboard shall refuse the save and name it.
- **E05-REQ-23 — Unique names:** IF a template's name matches another template's name, THEN the hiring dashboard shall refuse the save.

**No-contact flag (S3)**

- **E05-REQ-24 — Last contact:** The hiring dashboard shall take an application's last contact as the latest of: a Sent message, a logged contact, or the application's creation.
- **E05-REQ-25 — Flag:** WHILE an application has no outcome and its role is Open or On Hold, IF its last contact is 14 or more days ago, THEN the hiring dashboard shall flag it.
- **E05-REQ-26 — Flag on the list:** The hiring dashboard shall show the flag and the days since last contact on the role's candidate list and on the profile.
- **E05-REQ-27 — Count on the roles home:** The hiring dashboard shall show, on the roles home, the number of flagged applications for each Open or On Hold role.
- **E05-REQ-28 — Log contact:** The hiring dashboard shall let the hiring manager log a contact on an application with a date (today or earlier), a way (phone, email outside the app, in person, other) and a note of up to 1,000 characters.
- **E05-REQ-29 — Logged contacts shown:** The hiring dashboard shall show logged contacts with the messages on the profile and add a history entry for each.
- **E05-REQ-30 — Logged decision:** The hiring dashboard shall let the hiring manager mark a logged contact as the decision.
- **E05-REQ-31 — Failed doesn't count:** The hiring dashboard shall not count a Failed or Sending message as contact.

**Close the loop (S4)**

- **E05-REQ-32 — Who needs a decision:** The hiring dashboard shall treat an application as needing a decision message when its outcome is Declined or Hired and it has no Sent decision message and no logged decision.
- **E05-REQ-33 — Readout:** WHEN a role is Filled or Closed, the hiring dashboard shall show on the role page how many decided applications were told and how many were told within 5 business days of the decision.
- **E05-REQ-34 — Send to many:** The hiring dashboard shall let the hiring manager send one decision template to every application in a role that needs a decision message, from one screen.
- **E05-REQ-35 — Each listed:** The hiring dashboard shall list each recipient with a tick, and fill each message's fill-ins for that recipient.
- **E05-REQ-36 — Shared edit:** The hiring dashboard shall let the hiring manager edit the subject and body once for all recipients before sending.
- **E05-REQ-37 — Per-recipient result:** WHEN the batch is sent, the hiring dashboard shall show each recipient's result: Sent, Failed or skipped with the cause.
- **E05-REQ-38 — Prompt on decline:** WHEN the hiring manager declines or hires a candidate who has an email address, the hiring dashboard shall offer to send a decision message next.
- **E05-REQ-39 — No double send:** IF an application already has a Sent decision message, THEN the hiring dashboard shall leave it out of a batch.

**Follow-up after the retrospective (S5)**

- **E05-REQ-41 — Applicant requests aren't contact:** The hiring dashboard shall not count a message of kind applicant link as contact.
- **E05-REQ-42 — Told for this decision:** The hiring dashboard shall count a decision message or logged decision as told only when it was recorded on or after the application's current decision.
- **E05-REQ-43 — No late decision retry:** IF a person retries a decision message after the application was told or its outcome changed, THEN the hiring dashboard shall refuse the retry.
- **E05-REQ-44 — Unconfirmed stays out of the batch:** IF a candidate has an unconfirmed decision message, THEN the hiring dashboard shall not send them a decision message from the batch and shall point to their profile.
- **E05-REQ-45 — No wrong default:** IF the outcome's default decision template is missing, THEN the hiring dashboard shall start the decision message with no template and an empty draft.
- **E05-REQ-46 — Imported decisions:** The hiring dashboard shall leave out of the decision readout and the batch every imported application decided before its import.
- **E05-REQ-47 — Correct a logged contact:** The hiring dashboard shall let the person who logged a contact, or an admin, correct its date or its decision tick with a reason of 1–1,000 characters.
- **E05-REQ-48 — Corrections kept:** WHEN a logged contact is corrected, the hiring dashboard shall add a history entry with the old value, the new value and the reason.
- **E05-REQ-49 — Others refused:** IF any other user tries to correct a logged contact, THEN the hiring dashboard shall refuse it and record the refusal.

**Across**

- **E05-REQ-40 — Access and audit:** The hiring dashboard shall read and change messages, templates and logged contacts only through the data access layer, with audit details holding only ids, enum values and counts.

## Rules, edge cases and failure modes

| Case | What the product does |
|---|---|
| Email changed after sending | The message keeps the address it went to; the profile shows that address. |
| Sending to a Hired or Declined candidate | Allowed (decision follow-ups). The flag never applies to them. |
| Role On Hold | The flag still applies (candidates are still waiting). |
| Role Draft, Filled or Closed | No flag. |
| Double click on Send | The dialog disables Send while it runs; the server records one message per request. |
| Retry after a timeout that actually delivered | The email service gets the message id as an idempotency key, so a retry within 24 hours does not deliver twice. |
| Body contains `<b>` or a URL | Sent as text: the HTML copy escapes it; mail apps may still link bare URLs. |
| Templates referencing the role | `{role title}` is the role's current title at send time. |
| Test sender (D10) | If `EMAIL_FROM` is still Resend's test sender, Resend refuses recipients other than the account owner: the message is Failed. |
| Logged contact dated in the future | Refused. |

## Instrumentation

| Measure | Record | Read where, by whom |
|---|---|---|
| Closed loop (OKR-2) | `message` rows of kind decision with Sent status and time; logged decisions; `application.decided_at` | Role page readout at close (E05-REQ-33), hiring manager |
| Acknowledged (OKR-1) | E04's acknowledgment message rows (kind acknowledgment) | E04 adds its readout |
| Nobody left hanging (INV-5) | Last-contact query | Roles home count and candidate list |
| Every access recorded (INV-9) | Event list in the arch-epic, Audit events | Access log, admin |

## Seams

| Other side | What crosses | Owner |
|---|---|---|
| E02 profile, outcomes, close-out | Application, person email, outcome and `decided_at`; history writer | E02 (built) |
| E04 acknowledgment | E04 sends its automatic acknowledgment through E05's send-and-record (kind acknowledgment, no human sender) so OKR-1 is counted | E04 uses `src/comms/` |
| E03 share links | E03's reviewer emails may reuse the email adapter; they are not applicant Messages | E03 |
| E06 retention | Purges `message` and logged contact rows with their application | E06 |
| Resend | Sends; returns an id; idempotency key | Platform adapter (AD-11) |

## Changes to the parent

- None to scope. PRD OQ-7 (hanging limit) is answered by D6: 14 calendar days, with Log contact.
- Shared noun **Message** gains state Sending (= Queued) and a companion record, the **logged contact**.

## Chunky story slice map

| Story | Outcome | Journeys |
|---|---|---|
| **S1 — Send a message from the profile** | The hiring manager sends a templated, editable email to one candidate; it is recorded, shown on the profile and retried if it fails | E05-UJ-1 |
| **S2 — Edit the templates** | The hiring manager keeps the shared templates | E05-UJ-2 |
| **S3 — Nobody left hanging** | Flag at 14 days, counts on the roles home, Log contact | E05-UJ-3 |
| **S5 — Message-rule hardening** | Retro A1: contact and told rules hold across stories and epics; logged contacts can be corrected | E05-UJ-3, E05-UJ-4 |
| **S4 — Close the loop** | Decision readout, batch send after close, prompt after decline or hire | E05-UJ-4 |

Build order: S1 first (smallest useful: one message out, recorded). S2, S3 and S4 each need S1; they are independent of each other. S4 counts logged decisions from S3, so S4 builds after S3.

| Story | Items |
|---|---|
| S1 | E05-REQ-01 to 17, 40 |
| S2 | E05-REQ-18 to 23, 40 |
| S3 | E05-REQ-24 to 31, 40; INV-5 |
| S4 | E05-REQ-32 to 39, 40; OKR-2 |
| S5 | E05-REQ-41 to 49, 40 |
| All | INV-8 through E05-REQ-06; INV-9 through E05-REQ-40 |

## Open questions

| ID | Question | Owner | Needed by |
|---|---|---|---|
| E05-OQ-2 | Person step: check or set the `EMAIL_FROM` Worker secret to `<name>@mail.ccconbell.com` (D10) | Hiring manager / BMad HQ | Before the first real candidate message |

Closed: E05-OQ-1 (HM-Q1..Q9) decided 2026-12-15: the recommended answers.
