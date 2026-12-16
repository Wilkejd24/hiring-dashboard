---
type: epic
title: "Interview scheduling"
parent: initiative-hiring-dashboard
covers: [CAP-14]
okrs: [OKR-1]
invariants: [INV-1, INV-5, INV-7, INV-8, INV-9, INV-10]
sources: [_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/research-interview-scheduling.md, _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md]
companions: [docs/brand/DESIGN.md]
after: [epic-website-and-job-boards]
refined: true
risk: high
---

# Interview scheduling

## PRD

### Why

The hiring manager asked (verbatim): *"A step after that would be helpful tools for the interview process such as the ability to schedule interviews."*

**Replanned 2026-12-16** after their answers (through BMad HQ):

- *"I was hoping for something more like calendly that could look at my schedule and help suggest free opportunities to meet."*
- The church is on **Google Workspace**. The app reads **only the hiring manager's** calendar.
- **Staff only:** committee members without accounts get no invites from the app; the hiring manager forwards them by hand.
- **Candidates pick from offered times in the app.**

### What the research found ([research notes](research-interview-scheduling.md), see "Update")

- **An Internal OAuth app needs no Google verification.** It must live in a Cloud project owned by the church's Workspace organization, and that organization is created automatically. Cost $0.
- **Least-privilege scopes:**
  - `openid` and `email`, to show which account is connected;
  - `calendar.freebusy`, to read the hiring manager's availability;
  - `calendar.events.owned`, to create, change, read and delete events on calendars they own.

  Not verified: that this last scope allows outside attendees and Meet links. Story 1's person check tests it, with `calendar.events` as a one-line fallback.
- **Meet links** come from the API (`conferenceData`). Google sends the invites when `sendUpdates=all`.
- **A refresh token has no fixed expiry** for an Internal app. It stops on revoke, 6 months unused, or an admin restriction, and each case returns `invalid_grant`.
- **The Calendar API is free** at this volume.

### Outcome

- The hiring manager connects their Google Calendar once, in Settings, and sets working hours, interview length, buffer, minimum notice and how far ahead to look.
- Scheduling from a profile shows **suggested open times** from the hiring manager's real calendar. One click books it: the event lands on their calendar with a Meet link, and Google invites the candidate and the staff interviewers.
- Or the hiring manager offers several of those times, and the candidate picks one on their own page. The pick is checked against the calendar again before it's booked.
- Moves and cancellations from the app update the Google event. Moves and deletions made in Google Calendar come back to the app.
- If the calendar is disconnected or Google fails, scheduling still works with emailed `.ics` invites.

**OKR moved:** OKR-1's spirit, that applicants hear back: an `interview` message counts as contact (INV-5).

**Measure (proposed by John):** setting up an interview takes 0 back-and-forth emails when the candidate picks, and 1 when the hiring manager fixes the time.

### Scope

**In:**

- **A Google Calendar connection** for the hiring manager's account, with Connect, Disconnect, status and Reconnect, and **scheduling settings**:
  - working hours per weekday;
  - default length;
  - buffer before and after;
  - minimum notice;
  - lookahead days.
- **An Interview** on an application. It holds:
  - a title (default: the current stage name);
  - start and length;
  - a place: Google Meet (automatic when connected), in person, phone, or a video link (fallback only);
  - **staff** interviewers (always including the hiring manager);
  - a note to the candidate.

  Google is the main path; `.ics` email is the fallback.
- **Suggested times** from free/busy and the settings. The hiring manager can still type another time; they get a warning if it is busy.
- **The candidate picks a time** from 2–6 offered times on `/my`, re-checked against free/busy at the moment of the pick.
- **Reschedule and cancel** from the app, and **changes made in Google** reflected in the app (a check on the existing tick).
- **Needs you:**
  - Interviews this week;
  - Time not picked;
  - Times don't work;
  - Calendar needs reconnecting;
  - Changed in Google Calendar;
  - and the existing "Notes to write" after an interview.
- **The candidate's page** shows the interview, with "Add to calendar".

**Cut, with reasons:**

| Cut | Why | Revisit when |
|---|---|---|
| Reading other interviewers' calendars | The hiring manager asked for their own calendar only | They ask |
| Committee members (no accounts) as guests | The hiring manager said no; they forward invites by hand | They ask |
| Per-person calendar connections | One connection covers the ask | A second scheduler appears |
| Holding offered times on the calendar (tentative events) | It adds clutter. The pick re-checks free/busy, and a taken time is refused | Clashes happen in practice |
| Google booking pages | Bookings never reach the app | — |
| Reminder emails before an interview | Google Calendar reminds every attendee | Candidates miss interviews |
| Editable interview email templates | Fixed wording plus the scheduler's note | The hiring manager asks to reword |
| Interview scorecards or feedback forms | A PRD non-goal (no scoring against criteria) | — |
| No-show and attendance tracking | Low value at 2–3 hires a year | — |
| Rooms and resources | One building; the place is free text | — |
| Google Indexing, Workspace domain-wide delegation, service accounts | Not needed with one OAuth connection | — |

### Requirements

**Story 1: Connect Google Calendar**

- **E14-REQ-01** — Settings shall gain a **Calendar** tab for users with `role.manage`. It shows the connection status:
  - Not connected;
  - Connected as `<email>` by `<name>` since `<date>`;
  - Reconnect needed.
- **E14-REQ-02** — **"Connect Google Calendar"** shall run the OAuth authorization code flow with PKCE and a `state` value held in a signed, short-lived, `httpOnly` cookie:
  - the parameters are `access_type=offline`, `prompt=consent`, `include_granted_scopes=true`;
  - the scopes are `openid email https://www.googleapis.com/auth/calendar.freebusy https://www.googleapis.com/auth/calendar.events.owned`, in one constant;
  - the callback route is `/settings/calendar/callback`.

  The app keeps one connection. Connecting while one exists is refused with "Disconnect the current calendar first".
- **E14-REQ-03** — The callback shall exchange the code, read the email from the `id_token`, and store:
  - the **refresh token, encrypted** with AES-256-GCM (Web Crypto) under the Worker secret `GOOGLE_TOKEN_KEY`, with a fresh IV per write;
  - the email, the granted scopes, the connecting user and the time.

  Access tokens are never stored. Only `src/platform/google-calendar.ts` talks to Google, using plain `fetch`, and `src/platform/secret-box.ts` holds the encryption.
- **E14-REQ-04** — Any Google call that gets `invalid_grant` shall set the connection to **Reconnect needed**, keep the row, and record an audit event. Reconnect runs the flow again and replaces the token.
- **E14-REQ-05** — **"Disconnect"** shall be allowed for the connecting user or an admin. It calls `https://oauth2.googleapis.com/revoke` (a failure there is logged, not shown), deletes the token, and keeps existing interviews. Google-made interviews then show "Calendar disconnected: changes won't reach Google".
- **E14-REQ-06** — **Scheduling settings** on the same tab:
  - working hours per weekday (default Mon–Fri 9:00–17:00, church time);
  - default length (60 min);
  - buffer before and after (15 min);
  - minimum notice (24 hours);
  - lookahead (14 days);
  - slot step (30 min).

  These are validated and audited.
- **E14-REQ-07** — Missing `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` or `GOOGLE_TOKEN_KEY` shall hide Connect and show "Google Calendar isn't set up for this app yet". The settings still save, for the `.ics` path.
- **E14-REQ-08** — Connect, reconnect, disconnect and settings changes shall be audited (INV-9). Tokens and codes never appear in logs or the audit.

**Story 2: Schedule an interview from suggested times**

- **E14-REQ-10** — A profile shall show **"Schedule interview"** to users with `message.send`, for an application with no outcome (header actions on laptop, the More menu on phone).
- **E14-REQ-11** — The dialog shall ask for:
  - Title (default: the stage name);
  - Length (default from settings);
  - Where:
    - **Google Meet** (default when connected);
    - In person (place text, default the church address from `src/core/church.ts`);
    - Phone (details);
    - Video link (paste, `https` only; shown only when not connected);
  - **Interviewers:** staff users, with the hiring manager always included, and the note "Only <HM first name>'s calendar is checked";
  - Note to the candidate (1,000 characters).
- **E14-REQ-12** — When connected, the dialog shall show **Suggested times**:
  - The app reads free/busy for the connected primary calendar over the lookahead window.
  - A suggestion lies inside working hours, starts after the minimum notice, starts on a slot-step boundary, and doesn't touch a busy block once the buffer is added before and after.
  - Up to 3 suggestions per day, grouped by day, with "Show more"; times in church time, labelled "Central Time".

  The rule is a pure function, `src/hiring/slots.ts`, with unit tests for daylight-saving days.
- **E14-REQ-13** — **"Pick another time"** shall allow any date and start (15-minute steps). When connected, a time that overlaps a busy block warns "You're busy then"; the hiring manager can still book.
- **E14-REQ-14** (OKR-1) — **Book (Google path)** shall:
  1. Re-check free/busy for the chosen time.
  2. Create the event on the connected primary calendar with:
     - summary "<Title>: <Candidate> (<Role>)";
     - description: the role, the note, and the app's `/my` URL (no token);
     - the candidate and staff interviewers as attendees;
     - `conferenceData.createRequest` (`hangoutsMeet`) when Meet;
     - `conferenceDataVersion=1`, `sendUpdates=all`.
  3. Wait for the Meet link while its status is pending (up to about 10 seconds), then save the interview as **Scheduled** with the Google event id, the Meet URL and `via = google`.
  4. Send the candidate a short app email of new kind **`interview`**: "Your interview is booked", with the time, place or Meet link, interviewers' names, the note, and "You'll also get a calendar invite from <HM email>". No `.ics` is attached, because Google sends the invite.

  The `interview` kind is recorded in Messages and counts as contact.
- **E14-REQ-15** — When Google fails (network, 5xx, quota after retry), the dialog shall say "Google Calendar didn't respond" and offer **Try again** or **Send email invites instead**.
- **E14-REQ-16** — **Book (`.ics` path)**, when not connected or chosen as above, shall:
  - save the interview with `via = ics`, a stable UID (`interview-<id>@<host>`) and SEQUENCE 0;
  - send the candidate the `interview` email with an `.ics` (`method=REQUEST`);
  - send each staff interviewer an email with their own `.ics`.

  Each file lists only its recipient as ATTENDEE, with ORGANIZER = the From address and Reply-To = the scheduler. The builder is `src/comms/ics.ts` (RFC 5545/5546; text escaped; lines folded at 75 octets).
- **E14-REQ-17** — `src/platform/email.ts` and the system-message queue shall accept attachments and a Reply-To. The capture transport writes them for tests.
- **E14-REQ-18** — The profile shall show an **Interviews** card. Each interview shows title, when, where (with the Meet link), who, `via` (a "Google Calendar" or "Email invite" chip) and status: Scheduled, Times offered, Cancelled, or Held (Scheduled with its end in the past).
- **E14-REQ-19** — Interviews shall be in the full export (INV-7) and purged with their application. When the application is purged, a Google event that has not yet happened is deleted, if still connected. Every schedule and send is audited with ids and counts only (INV-9).

**Story 3: Reschedule, cancel, and changes made in Google**

- **E14-REQ-20** — A Scheduled interview's card shall offer **Change** and **Cancel interview**.
  - Change reopens the dialog with the current values and suggestions.
  - Google path: `events.patch` with `sendUpdates=all`.
  - `.ics` path: SEQUENCE + 1 and a `method=REQUEST` to everyone; a removed interviewer gets a `method=CANCEL`.
  - The candidate gets an `interview` email "Your interview has moved", with the old time struck through. A change to title or note only emails nobody unless "Let everyone know" is checked.
- **E14-REQ-21** — Cancel shall ask for an optional note.
  - Google path: `events.delete` with `sendUpdates=all`.
  - `.ics` path: SEQUENCE + 1 and a `method=CANCEL` to everyone.
  - The candidate gets "Your interview on <date> is cancelled", with the note.
- **E14-REQ-22** — When the connection needs reconnecting, Change and Cancel on a `via = google` interview shall be turned off, with "Reconnect Google Calendar to change this interview", linking to Settings.
- **E14-REQ-23** — **Changes made in Google:** the existing one-minute tick shall, every 15 minutes, `events.get` each Scheduled `via = google` interview that hasn't ended.
  - A `cancelled` status or 404 marks it **Cancelled in Google**.
  - A new start or end updates the interview's time and marks it **Moved in Google**.

  Both raise a Needs you item (story 4). No email goes out from the app on these; Google already told the attendees.
- **E14-REQ-24** — An interview whose application gets an outcome while still upcoming shall show "Still scheduled · cancel?". It is never cancelled automatically.

**Story 4: Interviews in Needs you, the Roles page and the candidate's page**

- **E14-REQ-30** — Needs you (users with `candidate.manage`) shall show **"Interviews this week"**: Scheduled interviews from now to 7 days ahead, soonest first, with Today and Tomorrow in words, candidate, role, place and Meet link. Interviewers, who land on `/roles`, see the interviews they're on there.
- **E14-REQ-31** — Needs you shall show:
  - **"Calendar needs reconnecting"** (with a link to Settings) while the connection is in that state;
  - **"Changed in Google Calendar"** items for interviews moved or cancelled there, each with "Tell <first name>" (opens the message dialog) and "Dismiss".
- **E14-REQ-32** — "Notes to write" shall also list an application when the user was a staff interviewer on an interview that ended in the last 14 days and has written no note on it since.
- **E14-REQ-33** — The candidate's page (`/my`) shall show **"Your interview"** for each upcoming Scheduled interview:
  - title;
  - church time, plus local time when it differs;
  - place, map link, Meet link or phone;
  - interviewers' first names;
  - the note;
  - **"Add to calendar"**: an `.ics` download through the applicant link, with the same UID for `.ics`-path interviews.

  A cancelled interview shows "Cancelled" for 7 days. The candidate sees only their own interviews (INV-8).

**Story 5: Let the candidate pick a time**

- **E14-REQ-40** — The dialog shall offer **"Book a time"** or **"Let <first name> pick"**. Pick mode lets the hiring manager tick 2–6 suggestions (or add times by hand), all with one length.
- **E14-REQ-41** — Sending offered times shall save the interview as **Times offered** and send the candidate an `interview` email "Pick a time for your interview", listing the times with a button to `/my`. No calendar event is created yet.
- **E14-REQ-42** — `/my` shall list the offered times that are still in the future, in church and local time. When connected, a time that is now busy on the hiring manager's calendar is hidden; free/busy is read when the page loads.
- **E14-REQ-43** — A pick shall:
  1. lock the interview row and a per-hiring-manager scheduling lock;
  2. re-check free/busy (connected) or app-interview overlap for the same staff (not connected);
  3. then book exactly as in E14-REQ-14 (Google path) or E14-REQ-16 (`.ics` path).

  A taken time shows "That time was just taken" with the rest. Two picks can't both win. If Google fails at pick time, the app books by `.ics` and Needs you says "Booked by email invite: Google didn't respond".
- **E14-REQ-44** — The candidate can choose **"None of these work"**, with a note of up to 500 characters.
- **E14-REQ-45** — Needs you shall flag:
  - **"Time not picked"** after 2 business days (`src/comms/business-days.ts`);
  - **"Times don't work"**;
  - and the card shall show "All offered times have passed" with **Offer new times** or **Cancel**.
- **E14-REQ-46** — Cancelling a Times offered interview shall email only the candidate: "Your interview times are withdrawn", with the note.

### Invariants

- **INV-1 / INV-8:**
  - Google events and `.ics` files hold only the candidate's name, the role, the time and place, and the note: no documents, writeup or notes.
  - The `/my` URL in the event has no token.
  - Each `.ics` lists only its recipient.
  - A candidate sees only their own interviews.
- **INV-5:** an `interview` message counts as contact.
- **INV-7:** interviews and offered times are in the full export.
- **INV-9:** connect, disconnect, settings, schedule, change, cancel, pick and sync results are audited, with no tokens or message bodies in the audit.
- **INV-10:** the refresh token is encrypted at rest under a Worker secret.
- **Never:** nothing is scheduled or sent because a stage changed. A person books, or the candidate picks.

### Stories

| # | Story | Size | After | Migrations (HQ numbers) | Person step |
|---|---|---|---|---|---|
| 1 | [Connect Google Calendar](tickets/story-connect-google-calendar.md) | M | Epic 13 | **0044** `calendar_connection`, `scheduling_settings` | Google Cloud project, Internal consent screen, OAuth client, Worker secrets, Workspace admin trust; the hiring manager connects; one test event |
| 2 | [Schedule an interview from suggested times](tickets/story-schedule-an-interview.md) | L | 1 | **0045** enum value `interview` on `message_kind` (alone); **0046** `interview`, `interview_interviewer` | DMARC on the sending domain (for the `.ics` fallback); a test booking with a real Gmail candidate address |
| 3 | [Reschedule, cancel, and changes made in Google](tickets/story-reschedule-and-cancel.md) | M | 2 | none | — |
| 4 | [Interviews in Needs you, the Roles page and the candidate's page](tickets/story-interviews-in-needs-you-and-on-the-candidates-page.md) | M | 2 | none | — |
| 5 | [Let the candidate pick a time](tickets/story-let-the-candidate-pick-a-time.md) | M | 3, 4 | **0047** `interview_slot`, `interview` columns for the "none work" note | — |

Stories 3 and 4 can run in parallel after story 2. **Migrations: 4 (0044–0047).** 0045 is enum-only and alone, as 0037 was.

### File ownership

| Story | Files it owns |
|---|---|
| 1 | `db/migrations/0044_calendar_connection.sql` + meta; `src/hiring/schema.ts` or `src/core/schema.ts` (the two tables; builder picks and notes it); `src/platform/google-calendar.ts`, `src/platform/secret-box.ts` (new); `src/hiring/scheduling-settings.ts`, `src/access/calendar.ts` (new); `app/(staff)/settings/calendar/**` (new, including `callback/route.ts`); `app/(staff)/settings/tabs.ts` (one tab); `cloudflare-env.d.ts` and `.dev.vars` example (the three secret names); tests |
| 2 | `db/migrations/0045_interview_kind.sql`, `0046_interview.sql` + meta; `src/hiring/schema.ts` (interview tables); `src/comms/model.ts`, `src/comms/schema.ts` (the kind); `src/comms/messages.ts` (attachments, Reply-To on the system queue); `src/platform/email.ts` (attachments); `src/comms/ics.ts`, `src/comms/interview-emails.ts`, `src/hiring/slots.ts`, `src/hiring/interviews.ts`, `src/access/interviews.ts` (new); `src/platform/google-calendar.ts` (event calls: append); `src/hiring/purge.ts`, `src/records/candidate-export.ts`; profile: `interviews-card.tsx`, `schedule-interview-dialog.tsx` (new), `page.tsx`, `profile-header.tsx`, `more-menu.tsx`, `profile-dialogs.ts`; tests |
| 3 | `src/hiring/interviews.ts`, `src/access/interviews.ts`, `src/comms/interview-emails.ts`, `src/platform/google-calendar.ts` (append only); `interviews-card.tsx`, `cancel-interview-dialog.tsx` (new), `schedule-interview-dialog.tsx` (edit mode); `app/internal/interview-sync/route.ts` (new); `worker.ts` (one job on the tick); tests |
| 4 | `src/hiring/needs-you.ts`, `src/access/needs-you.ts`, `app/(staff)/needs-you/needs-you-home.tsx`, `app/(staff)/page.tsx`, `app/(staff)/roles/page.tsx` (interviewer list); `src/access/applicant.ts`, `app/(apply)/my/page.tsx`, `app/(apply)/my/interview.tsx` (new), `app/(apply)/my/interview/[interviewId]/ics/route.ts` (new); tests |
| 5 | `db/migrations/0047_interview_slot.sql` + meta; `src/hiring/schema.ts` (`interview_slot`, columns); `src/hiring/interviews.ts`, `src/access/interviews.ts`, `src/access/applicant.ts` (append); `src/hiring/needs-you.ts`, `src/access/needs-you.ts` (two reasons); `src/hiring/purge.ts`, `src/records/candidate-export.ts` (slots); `schedule-interview-dialog.tsx` (pick mode), `interviews-card.tsx`; `app/(apply)/my/interview.tsx`, `app/(apply)/my/pick-time-form.tsx` (new), `app/(apply)/my/interview/[interviewId]/pick/route.ts` (new); tests |

### Person steps (all $0)

| # | Step | Who | Time |
|---|---|---|---|
| 1 | Sign in to console.cloud.google.com **with a church Workspace account**, accept the terms, and create a project (for example "Hiring dashboard"). Check its parent is the church's organization, not "No organization". | Hiring manager or Workspace admin | 10 min |
| 2 | APIs & Services › enable **Google Calendar API**. | Same | 2 min |
| 3 | OAuth consent screen: user type **Internal**, app name "Hiring dashboard", support email, the app's domain, and the four scopes in E14-REQ-02. | Same | 10 min |
| 4 | Credentials › **OAuth client ID** › Web application. Redirect URI: `https://hiring-dashboard-preview.justinwilke.workers.dev/settings/calendar/callback` (the one Worker, `hiring-dashboard-preview`, serves as production). **Never send the client ID or secret through chat, email or BMad HQ.** | Same | 5 min |
| 5 | The hiring manager pastes `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` into Cloudflare: Workers & Pages › hiring-dashboard-preview › Settings › Variables and Secrets › Add, type **Secret**. BMad HQ generates `GOOGLE_TOKEN_KEY` and sets it on the same Worker through the Cloudflare API, without displaying it. | Hiring manager; BMad HQ for the key | 5 min |
| 6 | Admin console › Security › API controls › Settings › Internal apps › **Trust internal apps** (or trust this client ID). Check that Meet lets outside people join. Changes can take up to 24 hours. | Workspace super admin | 10 min |
| 7 | In the app: Settings › Calendar › **Connect Google Calendar** as the hiring manager, then set working hours. | Hiring manager | 5 min |
| 8 | Book one test interview with an outside Gmail address as the candidate and a Meet link. If Google refuses attendees or Meet under `calendar.events.owned`, tell HQ; the builder swaps to `calendar.events` and the hiring manager reconnects. | Hiring manager | 5 min |
| 9 | For the `.ics` fallback: a DMARC record on the sending domain, and the From mailbox receives replies. | Whoever holds DNS | 10 min |

There is no Google verification, no fee and no waiting period. The only wait is up to 24 hours for admin console changes.

### Questions answered (hiring manager, 2026-12-16)

- **E14-Q1:** a Calendly-like connection to the hiring manager's Google Calendar; the church is on Workspace; read only the hiring manager's calendar. Replanned as above.
- **E14-Q2:** no. Staff only; the hiring manager forwards invites to the committee by hand.
- **E14-Q3:** the candidate picks from offered times in the app.

### Decisions (John, 2026-12-16)

- **D14-1:** One connection, Internal OAuth app, least-privilege scopes (G1). Plain `fetch`, no Google SDK.
- **D14-2:** Free/busy reads only the connected calendar (G2). Staff interviewers are invited but not checked.
- **D14-3:** Invites for Google-path interviews come from Google (`sendUpdates=all`). The app also sends the candidate a short `interview` email, because:
  - it is the record in Messages and counts as contact (INV-5);
  - it points to `/my`;
  - it says an invite is coming from the hiring manager's address.

  Staff get only Google's invite.
- **D14-4:** The refresh token is encrypted under `GOOGLE_TOKEN_KEY`. Access tokens are fetched per use and never stored (G4).
- **D14-5:** On `invalid_grant`: Reconnect needed, Needs you item, the `.ics` fallback for new interviews, and Change/Cancel locked on Google-made ones (G5).
- **D14-6:** Offered times are not held on the calendar. The pick re-checks, and a taken time is refused.
- **D14-7:** The app checks Google for changes every 15 minutes on the existing tick. It reflects moves and deletions and tells the hiring manager, without emailing anyone.
- **D14-8:** Who schedules: users with `message.send`. Events always go on the connected hiring manager's calendar, whoever presses Book.
- **D14-9:** Times are church time (`America/Chicago`); `/my` adds the candidate's local time; Google and `.ics` use UTC.
- **D14-10:** Interviews are never cancelled automatically. The card prompts instead.
- **D14-11:** Code over epic: the stories follow the code where file names differ, as Sofia noted in the first pass (export in `src/records/candidate-export.ts`; interviewers land on `/roles`).
- **D14-12:** With the calendar fully disconnected, a Google-made interview can still be **cancelled** app-only. The candidate is emailed, and the hiring manager is told to delete the event in Google. It can't be **changed**.

### Refinement notes (Sofia, accepted by John, 2026-12-16)

- **Staff `.ics` emails** go through `sendEmail` directly, because `queueSystemMessageTx` sends only to the application's person.
- **Purge:** Google events are deleted after the purge transaction commits, using event ids returned by `purgeApplicationTx` and `deletePersonTx`. Story 2 also owns `src/access/purge.ts`, `src/hiring/archive.ts` and `src/access/candidates.ts`.
- **The "moved" email** shows a "Was: <old time>" line, because the email body is escaped and can't strike text through.
- **The Google sync** is its own `interview_sync` job (`src/core/job-token.ts`). It runs on the tick from 07:00 to 22:00 church time, every 15 minutes.
- **"Changed in Google" alerts and Dismiss** live in `src/hiring/interview-alerts.ts` and `src/access/interview-alerts.ts`, because Needs you itself never writes.
- **Two numbers:**
  - The Google event id is the interview id, so a retried insert can't make a duplicate.
  - A Meet link still pending after 10 seconds is filled in by the sync.
- **0047 also adds `fallback_at` and `fallback_dismissed_at`,** for the "Booked by email invite" alert.
- **Tests:** Google calls in tests go through a fake (`GOOGLE_CALENDAR_TRANSPORT=fake`), as the email capture and AI draft fakes do.

