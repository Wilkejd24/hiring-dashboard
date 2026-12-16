---
type: epic
title: "Interview scheduling"
parent: initiative-hiring-dashboard
covers: [CAP-14]
okrs: [OKR-1]
invariants: [INV-1, INV-5, INV-7, INV-8, INV-9]
sources: [_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/research-interview-scheduling.md, _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md]
companions: [docs/brand/DESIGN.md]
after: [epic-website-and-job-boards]
refined: false
risk: medium
---

# Interview scheduling

## PRD

### Why

The hiring manager asked (verbatim): *"A step after that would be helpful tools for the interview process such as the ability to schedule interviews."* On 2026-12-16 they said the church uses **Google Calendar**.

How interviews are set up today (from UJ-1):

- The hiring manager and Chad interview first.
- Then the personnel committee interviews, often with them.
- Times are arranged by email.
- Committee members have no app accounts; they review through the share link.

### What the research found ([research notes](research-interview-scheduling.md))

- **Reading or writing Google Calendar through the API**
  - It needs scopes that Google counts as **sensitive**.
  - Per-person sign-in means Google's app review: privacy policy, demo video, and **days to months**.
  - A single church account avoids the review, but needs **Google Workspace admin** setup.
  - Forum reports describe failures when inviting attendees and creating Meet links that way.
- **Emailed `.ics` invites**
  - They work with **every** calendar, committee members' personal Gmail and Outlook included.
  - They need no Google setup.
  - Resend sends them as attachments. Gmail shows RSVP buttons only if the church's mail domain has a **DMARC** record.
  - Apple Mail shows "Add to Calendar" without RSVP.
- **Google booking pages** are free, but a booking made there never reaches the app and isn't tied to the candidate.

**So the epic is:**

- `.ics` invites by email.
- A pasted video link (with a "Create a Google Meet" shortcut).
- In-app self-scheduling from times the hiring manager offers.
- **No** Google Calendar API for now (decision S4).

### Outcome

- The hiring manager schedules an interview from the candidate's profile in under a minute.
- The candidate and every interviewer get an email invite that drops into their calendar. Changes and cancellations update the same calendar event.
- Instead of fixing a time, the hiring manager can offer a few times; the candidate picks one on their own page and everyone gets the invite.
- Needs you shows the week's interviews, interviews still waiting for the candidate to pick a time, and interviews just held with no notes.
- The candidate always sees their interview, in their own time zone, on their applicant page.

**OKR moved:** OKR-1's spirit, that applicants hear back. An interview email counts as contact for INV-5. The new measure is proposed by John and has not been accepted:

- **Interview set-up time:** the hiring manager's estimate of email back-and-forth per interview. Today it is several emails; the target is 0 for offered times and 1 for a fixed time.

### Scope

**In:**

- An **Interview** on an application:
  - a title (default: the current stage name, for example "First interview" or "Committee interview");
  - date, start time and length, in church time;
  - a place: in person (an address), video (a pasted link), or phone (details);
  - staff interviewers chosen from app users;
  - **outside guests** by name and email, for committee members without accounts;
  - an optional note to the candidate.
- **Invites by email** with an `.ics` file:
  - sent to the candidate (recorded in the candidate's Messages, counts as contact);
  - sent to each staff interviewer and guest (recorded in the audit);
  - the person scheduling is always on the invite.
- **Reschedule and cancel.** These update the same calendar event (same UID, higher SEQUENCE). Removing a guest sends that guest a cancellation.
- **Candidate's page** (`/my`): "Your interview" with time (church time and the candidate's own), place, link and "Add to calendar".
- **Offer times:** the hiring manager offers 2–6 times; the candidate picks one or says none work. A pick sends the invites. A time that clashes with another booked interview for the same staff is not offered to the candidate.
- **Needs you:**
  - "Interviews this week";
  - "Time not picked" (after 2 business days);
  - "Times don't work";
  - and after an interview, the existing "Notes to write" includes each staff interviewer's interview.

**Cut, with reasons:**

| Cut | Why | Revisit when |
|---|---|---|
| Google Calendar API sync (events written to the church calendar, Meet links made by the app) | Sensitive scopes and Workspace admin setup, with reports of failures; `.ics` already puts the event on every attendee's calendar (S1, S4) | Invites don't land, or the hiring manager wants a shared church calendar. Then use one Internal OAuth app (B2) |
| Free/busy lookups | Needs Calendar scopes (S6). The app warns only about clashes with interviews it knows | Same as above |
| Per-person calendar connections | Google review for External apps; too heavy for a church this size | Never at this size |
| Google booking page integration | Not tied to the candidate; nothing comes back (S3). A booking-page link can still go in an ordinary message today | — |
| Reminder emails before an interview | Calendars already remind; the candidate's page shows the interview | Candidates miss interviews |
| Editable interview email templates | Fixed wording plus the hiring manager's note covers it; avoids new template kinds in Settings | The hiring manager asks to reword |
| Interview scorecards or feedback forms | A PRD non-goal: no scoring against criteria. Notes stay as they are | — |
| No-show and attendance tracking | Low value at 2–3 hires a year; a note covers it | — |
| Rooms and resources | One church building; the place is free text | — |
| SMS reminders | No SMS provider in the stack | — |

### Requirements

**Story 1: Schedule an interview**

- **E14-REQ-01** — A profile shall show **"Schedule interview"** (header actions on laptop, the More menu on phone) to users with `message.send`, for an application with no outcome.
- **E14-REQ-02** — The dialog shall ask for:
  - **Title** (default: the current stage name);
  - **Date**, **Start time** (15-minute steps, church time, labelled "Central Time") and **Length** (30, 45, 60 or 90 minutes, or a custom 15–240);
  - **Where**, one of:
    - In person: place text, default the church address from `src/core/church.ts`;
    - Video: a link, `https` only, with a "Create a Google Meet" link to `https://meet.new` in a new tab and the hint "Copy the meeting link and paste it here";
    - Phone: details text;
  - **Interviewers:** staff users, with the scheduler checked and always included;
  - **Guests:** name and email, up to 10, for people without accounts;
  - **Note to the candidate** (optional, 1,000 characters).

  It shows a **preview** of the candidate's email before Send.
- **E14-REQ-03** — When a staff interviewer already has an app interview that overlaps, the dialog shall warn "<Name> has another interview at that time". The scheduler can still send.
- **E14-REQ-04** (OKR-1) — Send shall save the interview as **Scheduled** and send:
  - the candidate an email of new message kind **`interview`**: recorded in the candidate's Messages, counts as contact for INV-5, and follows the message release path but skips the undo hold, as the other system kinds do;
  - each interviewer and guest an email of their own.

  Every email carries an `.ics` attachment (`text/calendar; method=REQUEST`).
- **E14-REQ-05** — The `.ics` rules:
  - It is built by `src/comms/ics.ts` to RFC 5545/5546: one VEVENT with a stable `UID` (`interview-<id>@<app host>`), `SEQUENCE`, `DTSTAMP`, `DTSTART` and `DTEND` in UTC, `SUMMARY`, `LOCATION` and `DESCRIPTION`.
  - `ORGANIZER` is the From address. Each recipient's file lists **only that recipient** as `ATTENDEE`, so the candidate never sees guests' emails and guests never see each other's.
  - Text is escaped and lines are folded at 75 octets.
- **E14-REQ-06** — Email wording:
  - **Candidate:** subject "Interview for <Role> at Christ Community Church"; body with the time in church time with zone, the place (address, link or phone), the interviewers' names, the note, and "Can't make it? Reply to this email." Reply-To is the scheduler.
  - **Staff interviewer:** subject "Interview: <Candidate> for <Role>"; the time, the place and a link to the profile.
  - **Guest:** the same as staff, but with **no link and no applicant information** beyond the candidate's name and the role (INV-1, OKR-3).
- **E14-REQ-07** — The profile shall show an **Interviews** card listing the application's interviews: title, when, where, who and status (Scheduled, Times offered, Cancelled, Held). Held means Scheduled with its end in the past.
- **E14-REQ-08** — `src/platform/email.ts` shall accept attachments (`filename`, `content`, `contentType`) and pass them to Resend. The capture transport writes them for tests.
- **E14-REQ-09** — Scheduling and each send shall be audited with ids and counts only, never email bodies (INV-9). Interviews shall be included in the full export (INV-7) and purged with their application.

**Story 2: Reschedule and cancel**

- **E14-REQ-10** — A Scheduled interview's card shall offer **Change** and **Cancel interview**.
- **E14-REQ-11** — Change reopens the dialog with the current values. When the time, length or place changes, it raises `SEQUENCE` and sends everyone a `method=REQUEST` update. The candidate's email says "Your interview has moved" (or "…details changed") and shows the old time struck through, plus the new one.
- **E14-REQ-12** — A removed interviewer or guest shall get a `method=CANCEL` email for the same UID. An added one gets the invite. When only the title or note changes, nobody is emailed unless "Let everyone know" is checked.
- **E14-REQ-13** — Cancel asks for an optional note to the candidate, then raises `SEQUENCE` and sends everyone a `method=CANCEL`. The candidate's email says "Your interview on <date> is cancelled", with the note.
- **E14-REQ-14** — An interview whose application gets an outcome (Hired, Declined, Withdrew) while still upcoming shall show "Still scheduled · cancel?" on the card. It is never cancelled automatically.

**Story 3: Interviews in Needs you and on the candidate's page**

- **E14-REQ-20** — Needs you shall show **"Interviews this week"**, only when there are any: Scheduled interviews from now to 7 days ahead, soonest first, each with when (Today and Tomorrow said in words), candidate, role and place, linking to the profile.
  - An interviewer sees the interviews they are on.
  - Users with `message.send` see all of them.
- **E14-REQ-21** — "Notes to write" shall also list an application when the user was a staff interviewer on an interview that ended in the last 14 days and has written no note on that application since the interview ended.
- **E14-REQ-22** — The candidate's page (`/my`) shall show **"Your interview"** for each Scheduled upcoming interview:
  - title;
  - date and time in church time, plus the candidate's local time when it differs (from the browser);
  - place: a map link for in-person, the video link, or the phone details;
  - the interviewers' names;
  - the note;
  - **"Add to calendar"**, which downloads the current `.ics` through the applicant link.

  A cancelled interview shows "Cancelled" for 7 days. Past interviews disappear. Only the applicant's own interviews are shown (INV-8).

**Story 4: Let the candidate pick a time**

- **E14-REQ-30** — The schedule dialog shall offer **"Fixed time"** or **"Let <first name> pick"**. Pick mode asks for 2–6 start times (each at least 2 hours ahead) with one length. Where, interviewers, guests and note work as in Fixed time.
- **E14-REQ-31** — Sending offered times shall save the interview as **Times offered** and send the candidate an `interview` email: "Pick a time for your interview", listing the times and a button to their applicant page. No `.ics` is sent at this point, and guests get nothing yet.
- **E14-REQ-32** — The candidate's page shall list the offered times that are still in the future and still free, in church time and their local time. The candidate picks one and confirms.
  - The pick turns the interview **Scheduled** and sends everyone the invites from story 1.
  - The page then shows "Your interview".
- **E14-REQ-33** — A time shall be refused at pick time when another Scheduled interview already overlaps it for any of the same staff interviewers. The page says "That time was just taken" and shows the rest. Two picks at once can't both win: the pick is checked and saved in one transaction with a row lock.
- **E14-REQ-34** — The candidate can choose **"None of these work"** with an optional note (500 characters). The interview stays Times offered and is flagged.
- **E14-REQ-35** — Needs you shall flag:
  - **"Time not picked"** when times were offered 2 business days ago (church calendar, as in `src/comms/business-days.ts`) and none was picked;
  - **"Times don't work"** when the candidate said so;
  - each with action "profile".

  "Offer new times" on the card replaces the offered times and emails the candidate again.
- **E14-REQ-36** — When every offered time has passed with no pick, the card shall show "All offered times have passed" with "Offer new times" or "Cancel".

### Invariants

- **INV-1 / INV-8:**
  - A guest's email carries no profile link and no applicant data beyond the name and role.
  - A candidate sees only their own interviews.
  - Each `.ics` lists only its recipient as attendee.
- **INV-5:** an `interview` message counts as contact.
- **INV-7:** interviews and offered times are in the full export.
- **INV-9:** every schedule, change, cancel, pick and send is audited, with no message bodies in the audit.
- **Never:** no message goes out because a candidate changed stage, and nothing is scheduled automatically. A person always presses Send, or the candidate picks.

### Stories

| # | Story | Size | After | Migrations | Person step |
|---|---|---|---|---|---|
| 1 | [Schedule an interview](tickets/story-schedule-an-interview.md) | L | Epic 13 | **2** (enum value `interview` on `message_kind`, alone; then `interview` and `interview_guest`) | DMARC record on the sending domain; check the From mailbox gets replies; test invites in Gmail, Outlook and an iPhone |
| 2 | [Reschedule and cancel](tickets/story-reschedule-and-cancel.md) | M | 1 | none | — |
| 3 | [Interviews in Needs you and on the candidate's page](tickets/story-interviews-in-needs-you-and-on-the-candidates-page.md) | M | 1 | none | — |
| 4 | [Let the candidate pick a time](tickets/story-let-the-candidate-pick-a-time.md) | M | 1, 2 | **1** (`interview_slot`, plus `interview` columns for the "none work" note) | — |

Stories 2 and 3 can run in parallel once story 1 merges. **Migrations: 3.** Numbers to be assigned by BMad HQ. The enum migration must be alone in its file, as in 0037.

### File ownership

| Story | Files it owns |
|---|---|
| 1 | migrations (2) + meta; `src/hiring/schema.ts` (`interview`, `interview_guest`); `src/comms/model.ts` (`interview` kind in `messageKinds`, `systemMessageKinds`, `contactMessageKinds`, label); `src/comms/schema.ts` (enum value); `src/comms/ics.ts` (new); `src/comms/interview-emails.ts` (new); `src/platform/email.ts` (attachments); `src/hiring/interviews.ts`, `src/access/interviews.ts` (new); `src/hiring/purge.ts` and `src/access/exports.ts` (interviews in purge and export); `app/(staff)/roles/[roleId]/applications/[applicationId]/interviews-card.tsx`, `schedule-interview-dialog.tsx` (new), `page.tsx`, `profile-header.tsx`, `more-menu.tsx` (entry points only); tests |
| 2 | `src/hiring/interviews.ts` (change and cancel functions: append, don't restructure), `src/access/interviews.ts` (same), `src/comms/interview-emails.ts` (update and cancel wording); `interviews-card.tsx` (Change, Cancel), `cancel-interview-dialog.tsx` (new); `schedule-interview-dialog.tsx` (edit mode); tests |
| 3 | `src/hiring/needs-you.ts` (`notesToWriteTx` and the interviews-this-week read), `src/access/needs-you.ts`; `app/(staff)/needs-you/needs-you-home.tsx` (the section); `src/access/applicant.ts` (the applicant's interviews read); `app/(apply)/my/page.tsx`, `app/(apply)/my/interview.tsx` (new), `app/(apply)/my/interview/[interviewId]/ics/route.ts` (new); tests |
| 4 | migration + meta; `src/hiring/schema.ts` (`interview_slot`, columns); `src/hiring/interviews.ts` (offer and pick: append), `src/access/interviews.ts`, `src/access/applicant.ts` (pick); `src/hiring/needs-you.ts` (two reasons); `schedule-interview-dialog.tsx` (pick mode), `interviews-card.tsx` (offered state); `app/(apply)/my/interview.tsx` (pick list), `app/(apply)/my/pick-time-form.tsx` (new); tests |

Story 3 and story 4 both touch `src/hiring/needs-you.ts` and `app/(apply)/my/interview.tsx`. Story 4 runs after story 3 or rebases on it.

### Person steps

| Step | When | Cost | Time |
|---|---|---|---|
| Add a **DMARC** record for the church's sending domain (for example `v=DMARC1; p=none; rua=mailto:<church address>`) so Gmail shows the RSVP buttons. It may already exist; check it in Resend's domain page. | Before story 1 goes live | $0 | 10 min, needs DNS access |
| Make sure the From address (`EMAIL_FROM`) is a real mailbox, or forwards to the hiring manager, because calendar RSVP replies go there | Before story 1 goes live | $0 | 5 min |
| Send yourself a test invite on the preview: Gmail, Outlook (if any committee member uses it) and an iPhone | Story 1's check | $0 | 10 min |
| None for Google: no Cloud project, no API keys, no Workspace admin | — | $0 | — |

### Open questions (sent to BMad HQ)

- **E14-Q1:** Calendar approach. Recommendation: **email invites (.ics) now, with no Google Calendar connection.** Every interview lands in each person's calendar from the email, and no Google setup is needed.
  - Trade-off: the event isn't created on a shared church calendar by the app, and Meet links are pasted, not made by the app.
  - Revisit if invites don't land. That path needs Google Workspace admin access, which the hiring manager should confirm the church has.
- **E14-Q2:** May the app email committee members (no accounts) as interview guests by name and email? Their invite would hold only the time, the place, the candidate's name and the role, with no documents and no link.
  - Recommendation: **yes**.
- **E14-Q3:** Self-scheduling. Recommendation: the **candidate picks from times the hiring manager offers in the app.** This needs no Google setup, the pick comes back to the profile, and clashes are checked.
  - The alternative is Google's booking page, which is free, but bookings never reach the app.

### Decisions (John, 2026-12-16)

- **D14-1:** `.ics` invites, pasted Meet link, no Calendar API (S1, S2, S4).
- **D14-2:** One email per recipient, each `.ics` listing only its recipient as attendee. ORGANIZER is the From address, and Reply-To is the scheduler (S5).
- **D14-3:** The interview email is a new system message kind `interview`. It counts as contact, has fixed wording plus the scheduler's note, and is not an editable template.
- **D14-4:** Times are entered and shown in church time (`America/Chicago`, `src/core/church-date.ts`). The candidate's page also shows their local time. `.ics` uses UTC.
- **D14-5:** Clashes are only checked between app interviews for the same staff. There is a warning in Fixed time and a refusal at candidate pick time.
- **D14-6:** Interviews are never cancelled automatically, including when the application gets an outcome. The card prompts instead.
- **D14-7:** Who can schedule: anyone with `message.send` (hiring manager and admin). Interviewers see interviews but don't schedule them.

### Refinement notes (Sofia, accepted by John, 2026-12-16)

The code differs from this epic in these places. The stories follow the code:

- **Export:** the candidate export is built in `src/records/candidate-export.ts`, not `src/access/exports.ts`.
- **`queueSystemMessageTx`** gains an optional `replyTo` and `attachments` in `src/comms/messages.ts` (story 1).
  - The `.ics` is not stored, so a Failed interview message has no Retry. The hiring manager resends with Change › "Let everyone know".
- **Interviewers never see Needs you:** users without `candidate.manage` are sent to `/roles`.
  - So an interviewer's "Interviews this week" shows on the Roles page, next to "Notes to write" (story 3 also owns `app/(staff)/page.tsx` and `app/(staff)/roles/page.tsx`).
  - E14-REQ-20 and E14-REQ-21 apply there.
- **Story 1 also owns `profile-dialogs.ts`.** Story 4 also owns:
  - `src/access/needs-you.ts`
  - `src/hiring/purge.ts`
  - `src/comms/interview-emails.ts`
  - a pick route under `app/(apply)/my/interview/[interviewId]/pick/`
- **Columns:**
  - `interview_guest` holds either a staff user or a name and email.
  - Story 4 adds `offered_at`, `none_work_at` and `none_work_note` to `interview`.
- **Two picks at once:** story 4 also takes a lock per staff interviewer, so two candidates can't book clashing times that share a staff member.
- **Wording accepted:** cancelling offered times emails only the candidate: "Your interview times are withdrawn".
