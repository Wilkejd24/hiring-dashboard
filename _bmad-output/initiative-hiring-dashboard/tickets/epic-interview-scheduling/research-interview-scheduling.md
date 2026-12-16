---
title: "Research: interview scheduling with Google Calendar"
type: research
author: Mary (analyst), for John (PM)
date: 2026-12-16
for: epic-interview-scheduling (Epic 14)
---

# Research: interview scheduling with Google Calendar (2026-12-16)

This was read on 2026-12-16. Items marked **Not verified** come from forums or third parties.

## 1. Google Calendar API scopes and Google's app review

- **No Calendar scope is "restricted".** Google's restricted list covers Gmail, Drive, Fit, Chat and similar products, and has no Calendar scope. So there is **no paid CASA security assessment**. Source: <https://support.google.com/cloud/answer/13464325>.
- **Calendar scopes count as "sensitive".** Google uses reading Calendar events as its own example of a sensitive scope. Source: <https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification>.
  - Verification for sensitive scopes needs: brand verification, domain ownership in Search Console, a home page and privacy policy, a reason for each scope, a demo video on YouTube, and replies to Google's reviewers.
  - Google says review "can take up to 10 days". Third parties report 5 weeks to 3 months in practice (<https://www.pyas.io/guides/google-oauth-verification-calendar>).
  - No fee is stated.
- **An unverified app** shows a warning screen and is capped at 100 users. In "Testing" mode, refresh tokens expire after 7 days. Sources: <https://support.google.com/cloud/answer/7454865>, <https://support.google.com/cloud/answer/15549945>.
- **These cases skip review:**
  - **Internal apps.** Only users in the church's own Google Workspace can use them, and the church needs Workspace (not plain @gmail.com).
  - **A service account** that works only with its own data or through domain-wide delegation.
  - Source: <https://support.google.com/cloud/answer/13464323>.
- **Not verified:** whether `calendar.app.created` or `calendar.freebusy` is non-sensitive. Only the Cloud Console shows this.

## 2. One church account instead of per-person sign-in

- **Service account with domain-wide delegation (DWD).** It creates events as a church user, with no consent screen and no review.
  - Setup: a Workspace super admin authorizes the service account's client ID and scopes in the Admin console, which takes about 15 minutes. Source: <https://knowledge.workspace.google.com/admin/apps/control-api-access-with-domain-wide-delegation>.
  - It needs Google Workspace (the free Nonprofits edition works).
- **Without DWD**, a service account can't invite attendees. The API returns 403 `forbiddenForServiceAccounts`. This is from forum reports (<https://groups.google.com/g/gce-discussion/c/sALjIOCUzMU>). An open 2025 issue reports the error even with DWD (<https://issuetracker.google.com/issues/408598694>).
- **Meet links through the API:** `conferenceDataVersion=1` with `createRequest` and type `hangoutsMeet` (<https://developers.google.com/workspace/calendar/api/guides/create-events>). Forum reports say this fails for service accounts unless they impersonate a real user (**Not verified**).
- **Refresh token from an Internal OAuth app.** The church account consents once and the app keeps the token. It needs Workspace, and there is no review.

## 3. Invites by email (.ics), no Google connection

- **RFC 5546:**
  - `METHOD:REQUEST` creates or updates an event. It needs UID, DTSTAMP, ORGANIZER, DTSTART and an ATTENDEE.
  - `METHOD:CANCEL` needs UID, ORGANIZER and SEQUENCE.
  - The UID stays the same for the event's whole life, and SEQUENCE goes up on every change of time or status and on cancel.
  - Source: <https://www.rfc-editor.org/rfc/rfc5546.html>.
- **Whether Google Calendar adds an emailed invite automatically** depends on each recipient's "Add invitations to my calendar" setting. Source: <https://support.google.com/calendar/answer/13159188>.
- **Gmail hides the Yes/No/Maybe buttons** when the sending domain has no **DMARC** record (<https://help.luma.com/p/troubleshooting-google-calendar-invites>). Outlook needs ORGANIZER to be present.
  - Making ORGANIZER the same address as From is common advice, not a published rule. We follow it.
- **Resend:**
  - Attachments have `filename`, `content` and `contentType`. `.ics` is not on the blocked list, and the limit is 40 MB per email. Sources: <https://resend.com/docs/api-reference/emails/send-email>, <https://resend.com/docs/knowledge-base/what-attachment-types-are-not-supported>.
  - `text/calendar; method=REQUEST` works for Gmail and Outlook from SDK v3.5.0 on (<https://github.com/resend/resend-node/issues/198>).
  - **Gap:** Resend sends the invite only as an attachment, not inline, so Apple Mail shows "Add to Calendar" without RSVP (<https://github.com/resend/resend-go/issues/179>, October 2026). Attachments are not allowed on the batch endpoint, so send one email per recipient.

## 4. Google appointment schedules (booking pages)

- Free in personal Google accounts (one schedule, basic features). Premium features (several schedules, checking more calendars, reminders) come with Workspace, including the Nonprofits edition. The candidate books, and Google adds the Meet link and sends confirmations. Sources: <https://support.google.com/calendar/answer/10729749>, <https://workspaceupdates.googleblog.com/2024/03/transition-from-appointment-slots-to-schedules-google-calendar.html>.
- **Workspace for Nonprofits** is $0 per user. A US church must be a verified 501(c)(3). Google doesn't say outright that churches qualify. Source: <https://support.google.com/nonprofits/answer/3215869>.
- **Limit:** a booking made there never reaches the app. Anyone with the link can book, and it isn't tied to the candidate.

## 5. Free/busy

- `freebusy.query` covers up to 50 calendars per call. It needs a Calendar scope, so the same review story applies. Source: <https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query>.

## Options compared

| Option | What it gives | Hiring manager setup | Cost |
|---|---|---|---|
| **A. .ics invites by email (Resend)** | One-click add in Gmail and Outlook; updates and cancels through UID and SEQUENCE; works for any calendar, including committee members' personal ones | A DMARC record on the sending domain (DNS, about 10 minutes) | $0, no Google review |
| B1. Service account + DWD | Events placed on the church calendar, Meet links, free/busy | Workspace super admin, Cloud project, about 15 minutes; open reports of 403s | $0 |
| B2. Internal OAuth app, one church token | Same as B1 | Workspace required, one consent | $0 |
| C. Per-person OAuth | Each interviewer's own calendar | Google review of days to months (External); most build work | $0 in fees, a lot of time |
| D. Google booking page | Self-booking by Google | About 10 minutes to make the page | $0 |

## Decisions taken from this research (John, 2026-12-16)

| # | Decision | Why |
|---|---|---|
| S1 | **Build A (.ics by email).** | It works with every calendar, including committee members' personal Gmail or Outlook. It needs no Google project, no review and no Workspace admin. The church makes 2–3 hires a year. |
| S2 | **Video interviews use a pasted link.** The dialog has a "Create a Google Meet" link to `meet.new` (new tab), and the hiring manager pastes the link it makes. | Making Meet links through the API needs B1 or B2. Pasting a link takes 10 seconds. |
| S3 | **Candidate self-scheduling is built in the app** from times the hiring manager offers (story 4), not through a Google booking page. | A booking page isn't tied to the candidate, and nothing comes back to the app. The hiring manager can still paste a booking-page link into an ordinary message today. |
| S4 | **Google Calendar sync (B2) is cut for now**, with a trigger to revisit: invites aren't landing in calendars, or the hiring manager wants events placed on a shared church calendar. B2 is preferred over B1 if it comes back. | A, plus the hiring manager always being on the invite, already puts every interview on the hiring manager's Google Calendar. |
| S5 | **One email per recipient, ORGANIZER = the From address,** with Reply-To set to the person scheduling. | Resend's batch endpoint refuses attachments. Matching ORGANIZER and From is the safest setting for Gmail and Outlook. |
| S6 | **No free/busy.** The app warns only about clashes with interviews it already knows. | Free/busy needs Calendar scopes (option B). |
