---
type: epic
title: "Candidate messages"
parent: initiative-hiring-dashboard
covers: ["CAP-7"]
okrs: ["OKR-1", "OKR-2"]
invariants: ["INV-5", "INV-8", "INV-9"]
sources:
  - _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md
companions:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md
  - docs/brand/DESIGN.md
after: [epic-candidate-profiles-and-notes]
refined: true
risk: medium
---

# Candidate messages

## Description

The hiring manager sends updates and decisions from editable templates, and the app flags candidates with no contact for 14 days. Scope, decisions and edge cases are in the [epic PRD](prd-epic-candidate-messages/prd-epic-candidate-messages.md); design is in the [epic architecture](arch-epic-candidate-messages/arch-epic-candidate-messages.md) (AD-24..29), under spine AD-4, AD-7 and AD-10.

## Outcome

Every candidate hears from the church through the app, every message is on the record, and no open candidate goes 14 days without contact unnoticed.

## OKRs

- OKR-2 (Closed loop): measured by the decision readout at close (E05-REQ-33).
- OKR-1 (Acknowledged): E04 sends its acknowledgment through this epic's send-and-record.

## Invariants

- INV-5 (Nobody left hanging): E05-REQ-24..27.
- INV-8 (Applicant sees own only): a message goes only to its application's own person (E05-REQ-06).
- INV-9 (Every access recorded): E05-REQ-40.

## Requirements

Stated in full here and in the [epic PRD](prd-epic-candidate-messages/prd-epic-candidate-messages.md). OKR-2 (Closed loop) is measured by E05-REQ-33. OKR-1 (Acknowledged) is moved by Epic 4's acknowledgment, which E05-REQ-09 records as a Message.

**Sending (S1)**

- **E05-REQ-01 — Send from a profile:** The hiring dashboard shall let the hiring manager send an email message to the applicant of one application from its profile.
- **E05-REQ-02 — Start from a template:** WHEN the hiring manager chooses a template, the hiring dashboard shall fill the subject and body with the template's text and its fill-ins replaced.
- **E05-REQ-03 — Edit before sending:** The hiring dashboard shall let the hiring manager edit the subject and body before sending.
- **E05-REQ-04 — Unfilled fill-in:** IF the subject or body still holds a `{…}` fill-in at send, THEN the hiring dashboard shall refuse the send and name the fill-in.
- **E05-REQ-05 — Limits:** The hiring dashboard shall require a subject of 1–200 characters and a body of 1–10,000 characters.
- **E05-REQ-06 — Only the applicant:** The hiring dashboard shall send a message only to the email address of the application's own person, read at send time.
- **E05-REQ-07 — No email address:** IF the applicant has no email address, THEN the hiring dashboard shall offer no send and say why.
- **E05-REQ-08 — Reply-To:** The hiring dashboard shall set each message's Reply-To to the sending user's email address.
- **E05-REQ-09 (OKR-1) — Every message is a record:** WHEN the hiring manager sends a message, the hiring dashboard shall record the message with its recipient address, subject, body, kind, template, sender, time and status before handing it to the email service.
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
- **E05-REQ-33 (OKR-2) — Readout:** WHEN a role is Filled or Closed, the hiring dashboard shall show on the role page how many decided applications were told and how many were told within 5 business days of the decision.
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

## Story Coverage Matrix

| Story | Items |
| --- | --- |
| 5.1 Send a message from the profile | E05-REQ-01..17, 40; INV-8, INV-9 |
| 5.2 Edit the message templates | E05-REQ-18..23, 40 |
| 5.3 Nobody left hanging | E05-REQ-24..31, 40; INV-5 |
| 5.4 Close the loop | E05-REQ-32..40; OKR-2 |
| 5.5 Message-rule hardening | E05-REQ-41..49, 40; INV-5 |

## Done when

- Every candidate in a closed hire got a decision message (readout shows n of n told).
- On the deployed preview, a message reaches the hiring manager's own inbox from a test profile and shows as Sent.
- Automated tests show interviewers refused every send, template edit and contact log, each refusal recorded.

## Boundaries

- Non-goal: automatic sending (D1); the acknowledgment's automation is E04's.
- Non-goal: inbound email; replies go to the sender's own inbox (AD-7).
- Non-goal: scope owned by sibling epics in the initiative's Epic map.

## References

- parent — _bmad-output/initiative-hiring-dashboard/initiative-hiring-dashboard.md, section Capabilities
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, section Capability map

## Notes

- Decision: 2026-12-15 refined headless by John (PRD), Winston (arch) and Sofia (stories) for BMad HQ. HM-Q1..Q9 decided by the hiring manager 2026-12-15: the recommended answers.
- Decision: 2026-12-15 migration order: 5.1 adds the first comms migration, 5.3 the second; each is renumbered after merging origin/main before its PR (Epics 3 and 4 build in parallel; retro A6).
- Decision: 2026-12-15 retrospective accepted (accepted-with-open-items); D11 confirmed; story 5.5 added from retro A1 with the contact correction (D12), by the hiring manager through BMad HQ. Stories 5.1–5.4 closed as done by Sofia.
- Person step P1: check or set the `EMAIL_FROM` Worker secret to `<name>@mail.ccconbell.com` (Resend domain verified 2026-12-08) before real candidates (D10).
- Checks owed (2026-12-16): story 5.5 is merged and marked built; its Safari check is owed (see the [Safari and iPhone checklist](../../../../docs/checklists/safari-iphone-checks.md)). It is marked done once the hiring manager records the check.
