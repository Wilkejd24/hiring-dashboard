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

---

## Update, 2026-12-16 (later): connecting the hiring manager's Google Calendar

The hiring manager answered Q1: *"I was hoping for something more like calendly that could look at my schedule and help suggest free opportunities to meet."*

- The church is on **Google Workspace**.
- The app reads **only the hiring manager's** calendar.

Decisions S1, S2, S4 and S6 above are replaced for the main path. The `.ics` email path stays as the **fallback**, used when the calendar isn't connected or Google fails.

### Scopes (least privilege)

| Need | Method | Narrowest scope | Source |
|---|---|---|---|
| Show which account is connected | id_token | `openid`, `email` | <https://developers.google.com/identity/protocols/oauth2/scopes> |
| Free/busy on the hiring manager's own calendar | `freebusy.query` | `https://www.googleapis.com/auth/calendar.freebusy` ("View your availability in your calendars"). `calendar.events.freebusy` is wider. | <https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query>, <https://developers.google.com/workspace/calendar/api/auth> |
| Create, change, delete and read interview events on the hiring manager's primary calendar | `events.insert`, `patch`, `delete`, `get` | `https://www.googleapis.com/auth/calendar.events.owned` ("…events on Google calendars you own"). `calendar.events` reaches every calendar they can see. `calendar.app.created` covers only calendars the app creates. | <https://developers.google.com/workspace/calendar/api/v3/reference/events/insert> (and patch, delete, get) |

- **Not verified:** that `calendar.events.owned` allows attendees and Meet creation. No Google page limits fields by scope.
  - Story 1's person check runs one test event, with an outside attendee and a Meet link.
  - If that fails, the builder swaps to `calendar.events`. That is one constant, and the hiring manager reconnects once.

### No Google review: an Internal app

- An app whose OAuth consent screen is **Internal**, in a project owned by the church's Workspace organization, needs **no verification**: no unverified-app screen and no 100-user cap. It "might need approval from an organization administrator." Source: <https://support.google.com/cloud/answer/13464323>.
- **The Cloud organization is created automatically** when a Workspace user first accepts the Cloud console terms, or creates a project. Projects made earlier sit under "No organization" and must be moved. Source: <https://docs.cloud.google.com/resource-manager/docs/creating-managing-organization>.
- **Admin console:**
  - Security › API controls › Settings › Internal apps › **"Trust internal apps"**, or trust this client ID. This keeps the app working if Calendar is later set to Restricted. Source: <https://knowledge.workspace.google.com/admin/apps/control-which-third-party-and-internal-apps-access-google-workspace-data>.
  - **Meet safety settings** must let outside people join. Source: <https://support.google.com/a/answer/7304109>.
- **Google Cloud session control** applies to Cloud scopes, not Calendar. That is inferred; when it applies, the error is `invalid_grant` / `invalid_rapt`. Source: <https://knowledge.workspace.google.com/admin/security/set-session-length-for-google-cloud-services>.

### Tokens

- **Authorize** with `access_type=offline&prompt=consent&include_granted_scopes=true`. The refresh token comes only on that consent. Source: <https://developers.google.com/identity/protocols/oauth2/web-server>.
- **No fixed expiry** for an Internal app in production. The 7-day expiry is for External apps in Testing.
- **A refresh token stops working** when:
  - the user revokes access;
  - it goes 6 months unused;
  - the account goes over 100 tokens per client;
  - an admin restricts the service (`admin_policy_enforced`);
  - session control applies.

  A password change does not end it for Calendar-only scopes. Every case returns **`invalid_grant`**. Source: <https://developers.google.com/identity/protocols/oauth2>.
- **Revoke from the app:** `POST https://oauth2.googleapis.com/revoke`, form body `token=<token>`.
- **Access tokens** last about an hour.

### Meet links and quotas

- **Meet link:** `conferenceData.createRequest` with a new `requestId` and `conferenceSolutionKey.type: "hangoutsMeet"`, and `conferenceDataVersion=1`. The status goes `pending` → `success`; re-read with `events.get` while it is pending. No Workspace edition requirement is documented. Source: <https://developers.google.com/workspace/calendar/api/guides/create-events>.
- **Cancelled events:** a deleted event reads back as `status: "cancelled"`. Source: <https://developers.google.com/workspace/calendar/api/v3/reference/events>.
- **Quotas:** 10,000 requests a minute per project and 600 a minute per user. The Standard Tier never charges. On 403/429 `usageLimits`, retry with backoff. Source: <https://developers.google.com/workspace/calendar/api/guides/quota>.
- **Cloudflare Workers:** plain `fetch` for the authorize, token, revoke and Calendar endpoints. No `googleapis` SDK (engineering judgement).

### Decisions replacing S1, S2, S4 and S6 (John, 2026-12-16)

| # | Decision |
|---|---|
| G1 | **One Google connection,** for the hiring manager's own account, through an Internal OAuth app in the church's Cloud project. Scopes: `openid email calendar.freebusy calendar.events.owned`. |
| G2 | **Free/busy reads only the connected calendar.** Staff interviewers are invited, but their calendars aren't checked (hiring manager, 2026-12-16). |
| G3 | **Interview events are created on the hiring manager's primary calendar,** with a Meet link for video, the candidate and staff interviewers as attendees, and `sendUpdates=all`, so the **invites come from Google**. |
| G4 | **The refresh token is stored encrypted** (AES-256-GCM with Web Crypto) in Neon, under a Worker secret key `GOOGLE_TOKEN_KEY`. Access tokens are never stored; each is fetched when needed. A row lock stops two requests from refreshing at once. |
| G5 | **On `invalid_grant` the connection is marked "Reconnect needed".** Needs you and Settings say so. New interviews fall back to the `.ics` path. Google-made interviews can't be changed from the app until the calendar is reconnected. |
| G6 | **`.ics` email stays the fallback,** for when the calendar isn't connected or Google fails, as the first plan designed it. |
