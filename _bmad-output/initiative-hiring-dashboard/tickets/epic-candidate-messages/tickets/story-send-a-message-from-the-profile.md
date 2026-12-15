---
id: 1
type: story
title: "Send a message from the profile"
parent: epic-candidate-messages
covers: [E05-REQ-01, E05-REQ-02, E05-REQ-03, E05-REQ-04, E05-REQ-05, E05-REQ-06, E05-REQ-07, E05-REQ-08, E05-REQ-09, E05-REQ-10, E05-REQ-11, E05-REQ-12, E05-REQ-13, E05-REQ-14, E05-REQ-15, E05-REQ-16, E05-REQ-17, E05-REQ-40]
okrs: []
invariants: [INV-8, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md, docs/brand/DESIGN.md]
after: []
refined: true
hitl: false
risk: high
---

# Send a message from the profile

## Description

The hiring manager sends a templated, editable email to one candidate from the profile; it is recorded, shown on the profile, and can be retried if it fails.

## Requirements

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
- **E05-REQ-40 — Access and audit:** The hiring dashboard shall read and change messages, templates and logged contacts only through the data access layer, with audit details holding only ids, enum values and counts.

## Invariants & Boundaries

- Binding invariants: `INV-8`, `INV-9`
- Must not change: No message is sent without a person pressing Send (D1).
- Must not change: Audit details never hold addresses, subjects or bodies (AD-4).
- Must not change: Tests never send real email: capture transport or a mocked adapter.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E05-REQ-01..03 | HM opens Send message, picks 'Application update', edits body | Filled subject/body shown; edited text is what the capture file holds | Integration + e2e |
| E05-REQ-04 | Body keeps {first name} | Refused naming {first name}; nothing recorded | Integration |
| E05-REQ-06, INV-8 | Person's email changed after draft | Message goes to the address read at send | Integration |
| E05-REQ-07 | Candidate without email | No Send button; reason shown; server refuses | Integration + e2e |
| E05-REQ-08 | Send as hiring manager | Reply-To = sender's email | Integration (capture) |
| E05-REQ-09..11 | Adapter throws | Row Failed with code; history message_failed; Try again shown | Integration (mocked adapter) |
| E05-REQ-12 | Retry a Failed and a 10-min-old Sending message | Same row, attempts 2, same idempotency key; a fresh Sending one is refused | Integration |
| E05-REQ-13, 14 | Open profile | Messages newest first; history entry without text | e2e |
| E05-REQ-17 | Body with <b>x</b> and two paragraphs | HTML has &lt;b&gt; and two <p> | Unit |
| E05-REQ-40, D7 | Interviewer sends | Refused and recorded; interviewer still sees messages | Integration |
| Audit | Any send | Events hold ids/kind/status only | Integration |

Verify: On the deployed preview, the hiring manager sends 'Application update' to a test candidate whose email is the hiring manager's own, edits the text first, receives it with Reply-To set to their address, and sees it as Sent on the profile and in the history; a candidate on another address shows Failed with Try again.

## References

- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md (Decisions, Journeys, Rules)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md (AD-24..29)
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-4, AD-7)
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-15 adopted from the epic PRD's slice map. HM-Q1..Q9 recommendations in force until the hiring manager answers (E05-OQ-1).
