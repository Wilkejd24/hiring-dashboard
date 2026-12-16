# Safari and iPhone checks still owed

Every hands-on check still owed for Epics 5 to 9, as of 2026-12-16. Do them on the **preview** site with test data only, never with real applicants. Tick a box when the step works as described. If a step doesn't work, write down what you saw next to it.

When every box under a story is ticked, send the date to BMad HQ. The story is then recorded as checked and marked done.

**Which steps need what**

- **(iPhone):** do it in Safari on an iPhone.
- **(Mac):** do it in Safari on a Mac.
- **(own email):** the step sends an email you must receive. Use a test candidate whose email address is your own. Each test person needs a different address. If your email service supports it, use a + variant of your address, such as `yourname+test1@…`.
  - Steps that need your own email: 5.5 steps 1–2; 6.11 un-archive step 1; 7.17 step 2; 7.18 step 1; 8.1 step 1; 8.5 steps 1–2; 8.7 steps 1–2; 9.4 step 1; 9.5 step 2.
- **iPhone steps:** every step marked (iPhone). Most of Epics 7, 8 and 9 need the iPhone; Epics 5 and 6 need only the Mac.

**Before you start**

1. [ ] (developer) In Cloudflare, the hiring-dashboard Worker shows two scheduled triggers on both preview and production: every minute (`* * * * *`) and daily (`17 8 * * *`). (6.7, 9.4)
2. [ ] (developer) The email service sends delivery events to the preview and production sites, and the Worker secret `EMAIL_WEBHOOK_SECRET` is set on both. Without this, 9.5 can't pass.
3. [ ] (developer) Confirm the preview's sending address can reach your inbox. Resend's test sender only reaches the Resend account owner's address.
4. [ ] Have ready: a test role that works with minors, with a few test candidates at different stages, including one at Committee vote; a second hiring-manager account and an admin account; and an interviewer account whose email you can read.

A message you send now waits **5 minutes** before it goes, shown as Scheduled, with Cancel message and Send now. Where a step says "wait for the email", either wait 5–6 minutes or press **Send now**.

---

## Epic 5: Candidate messages

### 5.5 Message-rule hardening

1. [ ] (iPhone, own email) Open your own-email test candidate. Choose **Move ▾ → Decline** and keep "Send the decision message now" ticked. The message should be readable without zooming, and the keyboard should not cover Confirm. Press Confirm. *(Also covers 7.13.)*
2. [ ] (own email) On the profile's **Activity** tab, the decline and the message appear, first as Scheduled. After about 5–6 minutes the message shows as Sent, and the "Not moving forward" email is in your inbox. *(Also covers the sending half of 9.4.)*
3. [ ] (Mac) Reopen that application and record a hire. On the role page, the readout shows the hire as **not yet told**.
4. [ ] (Mac) In the role's **⋯** menu, open **Send decision messages → Hired**. The candidate is listed and the message starts from "Welcome aboard". Close it without sending. The candidate's profile offers the prompt to tell them.
5. [ ] (Mac) On a candidate with a logged contact, open **Activity** and press **Correct** on that contact. Change the date, type a reason and press Save. Activity shows the old date, the new date and the reason, and the "No reply in N days" chip follows the new date.
6. [ ] (Mac) Sign in as the second hiring manager, not the one who logged the contact: there is **no** Correct button on it. Sign in as the admin: the Correct button **is** there.

## Epic 6: Records and safeguards

### 6.7 Daily purge

1. [ ] (Mac) **Settings → Records** shows a "last run" line. Before 2027-02-01 it shows no run yet.
2. [ ] (Mac, **on or after 2027-02-01**) **Settings → Records** shows a run. A past-due test application is gone, and a test application on legal hold is still there.

### 6.10 A stuck message can't send twice

You will need a developer to make a test message look stuck on "Sending" for over 23 hours first.

1. [ ] (Mac) On that profile's **Activity** tab, the message reads "Not confirmed: this message may have reached the candidate." and offers **Send again**.
2. [ ] (Mac) Press Send again. The confirm button stays greyed out until you tick "I've checked the candidate didn't receive it", turns on when you tick it, and greys out again when you untick it. Then close it.

### 6.11 Remove an applicant added by mistake (and the un-archive fix)

1. [ ] (Mac, own email) Archive a test candidate whose email is yours (**⋯ More → Archive**). They disappear from the role's list and from search, and **Showing ▾ → Archived** shows them. Then apply to the same role through the public job page with that same email. The person is no longer archived, the new application is on the role page, and Activity shows "unarchived … (a new application came in)".
2. [ ] (Mac) Archive another test candidate, then unarchive them. They are back in the role list and in search.
3. [ ] (Mac, as admin) On a test candidate, choose **⋯ More → Delete permanently** and type their name to confirm. The profile is gone, the role list no longer shows them, and their document link no longer opens.
4. [ ] (Mac) Put a legal hold on another test candidate (**⋯ More → Records and legal hold**), then try Delete permanently. It is refused.

## Epic 7: UX overhaul

Epic 7's iPhone walk-through (Needs you first, open a flagged candidate, read the first screen, decline and tell in one dialog) is covered by 7.6, 7.9 and 5.5 step 1 done on the iPhone.

### 7.1 One vocabulary and a /roles address

1. [ ] (iPhone) Menu → **Roles** opens the Roles list. Open a role and tap "Roles" in its breadcrumb: you are back on the Roles list.
2. [ ] (iPhone) A candidate nobody has contacted for a while shows "No reply in N days". On a role's public job page, step names show without "(Questionnaire)", "(Intro video)" or "(Assessments)".

### 7.2 Ended roles open on every candidate

1. [ ] (iPhone) Open a Filled role. The hired person is at the top, then the declined ones, and there is no "No candidates match this filter" message.

### 7.3 Compact header on iPhone

1. [ ] (iPhone) On any staff page the header is one row. The menu opens and closes. Tapping search brings up a keyboard whose Search key runs the search.
2. [ ] (iPhone, VoiceOver on) The two header buttons are read as "Menu" and "Search candidates".

### 7.4 Candidate list fits an iPhone

1. [ ] (iPhone) Open a role with several candidates. Each candidate is two lines, and the No reply chip, tick box and "Not opened" marker show without sideways scrolling. Tapping a row opens the profile. Turned sideways, the list still fits.

### 7.5 Needs-you rules

1. [ ] (Mac, then iPhone) On a role, the Needs you chips show on the candidates you expect (new, no reply, returned step, vote waiting), and the **Needs you (N)** filter shows only those.

### 7.6 Needs-you home

1. [ ] (iPhone) Sign in as the hiring manager. Needs you is the first screen and each row fits the screen width. On a candidate marked No reply, tap **Message**: the profile opens with the message box already open.

### 7.7 Role menu and committee link tab

1. [ ] (iPhone) On a role, open the **⋯** menu: every item fits and opens its page. On the **Committee link** tab, create a link and copy it: "Copied" shows.

### 7.8 Profile header with three actions and a More menu

1. [ ] (iPhone) Open a finalist. The header shows name, stage and rating. Move, Message and Note sit in a bottom bar that stays put while scrolling and is not hidden by Safari's toolbar.
2. [ ] (iPhone) Tap **Note**, write a line and save. The sheet closes, and the note appears once, at the top of Activity. *(Also covers 7.10.)*
3. [ ] (iPhone) In **⋯ More**, Archive… and Delete permanently… are at the end, below a line.
4. [ ] (Mac) Using the Tab key, move through the header and the More menu. You can always see where you are, and Escape closes the menu.

### 7.9 Profile in three sections

1. [ ] (iPhone) Open an Applied candidate. The resume and answers are on the first screen. Tap Application, then Activity, then Overview; the Back button returns to the previous tab.
2. [ ] (iPhone) Open the resume from Overview. It opens in Safari's viewer, and coming back returns you to Overview.

### 7.10 One activity timeline

1. [ ] (iPhone) On a finalist with lots of history, open **Activity**. Rows are readable, the filters fit on one line or scroll sideways, and tapping a message opens it in place with no zooming.

### 7.11 Profile follows the stage

1. [ ] (iPhone) On the minors role, an Applied candidate's Overview shows only Resume, Answers and Notes. A candidate at Committee vote also shows Writeup, Committee and Background check.
2. [ ] (iPhone) Change that candidate's background check to Cleared. The badge changes at once.
3. [ ] (iPhone) Turn on **⋯ More → Show all sections**, then reopen the Applied candidate. Every section is there.

### 7.12 Record a vote and finish the step

1. [ ] (iPhone) On a candidate at Committee vote, record a Recommended committee vote and leave "Also move to …" ticked. The dialog fits the screen, the date picker is Safari's own, and afterwards the stage shows Consistory vote.
2. [ ] (iPhone) On the minors role, record an Approved consistory vote for a candidate whose background check is **not** Cleared. "Also record the hire" is greyed out, with the reason shown.

### 7.13 Decline and tell in one dialog

Covered by 5.5 steps 1–2.

### 7.14 Forward moves without a typed reason

1. [ ] (iPhone) Move a candidate forward without typing anything (Move ▾, the next stage, Move). It saves, and beside the stage it reads "moved by {your name}, just now". If it offers to send a message, tap Not now. *(Also covers 9.2.)*
2. [ ] (iPhone) Try to move a candidate back a stage without a reason. The dialog asks for one.

### 7.15 Share selected candidates

1. [ ] (iPhone) On a role's list, tick two candidates. The "2 selected · Share with committee" bar stays above Safari's toolbar. Tap Share with committee and create the link: "Copied" shows, and pasted into Notes it is a /r# address.

### 7.16 One Settings page

1. [ ] (iPhone) Open **Settings** from the menu. The tabs scroll sideways if they don't fit, and each tab opens, including Onboarding.
2. [ ] (Mac) Type the preview address followed by `/records`. It lands on Settings › Records and holds.

### 7.17 Apply on iPhone in fewer scrolls

1. [ ] (iPhone) Open a public job page. An Apply button floats at the bottom and jumps to the form, and "See all steps" opens the full hiring process.
2. [ ] (iPhone, own email) Apply with a new address of your own and a resume picked from Files. The confirmation shows. In the email you receive, open the link: the applicant page shows "You applied …" and the steps. **Don't open this application as staff yet** (9.1 uses it).

### 7.18 Interviewer notes to write

1. [ ] (iPhone, own email) Sign in as the interviewer. The interviewer needs a candidate who has moved past the first stage since their last note. "Notes to write" sits above the roles. Tapping a name opens the profile with the note box already open.

### 7.19 Records dates, hold links and clearer refusals

1. [ ] (Mac) In **Settings › Records and holds**, tap a candidate hold: the candidate's profile opens. A declined candidate's purge date is the day the purge runs in Central time. Hired candidates show "Kept: hired" instead (8.2).

### 7.20 Previous and next candidate

1. [ ] (iPhone) On a role, choose **Showing ▾ → Committee review**, sort by Added and open the second candidate. The header says "2 of N". Next and Previous open the neighbours from that same list, on the same tab, and are not hidden by Safari's toolbar. On the last candidate, Next is greyed out.
2. [ ] (Mac) Using the Tab key, you can reach Previous and Next and see where you are.

### 7.21 Role setup in steps

1. [ ] (Mac) Create a role and walk the five steps with **Save and continue**. A tick appears on the left for each, and reloading keeps you on the same step. "Open the role" while it has no stages names Stages and links there.
2. [ ] (Mac) Leave part-way with **Save and finish later**. On the Roles list the role is still Draft.
3. [ ] (iPhone) Open the same role's Setup. It shows "Step 2 of 5 · Application", the step menu lists all five steps, and Back and Save and continue are not hidden by Safari's toolbar.

## Epic 8: Welcome and onboarding

Do these in the order below; later steps reuse the same test hire. Do 8.5 and 8.6 before 8.7, because a reminder sends a fresh welcome link that ends the old one.

### 8.3 Onboarding checklist templates

1. [ ] (Mac) In **Settings → Onboarding**, edit the starter template "New staff member". Add a task marked "only if the role works with minors" and attach a PDF to it. Attach a file to the "staff handbook" task too (8.6 needs it).
2. [ ] (Mac) Copy a template, retire the copy, then restore it.

### 8.2 Hired records kept

1. [ ] (Mac) In **Settings → Records**, hired candidates show "Kept: hired (pending the employment lawyer)" and no purge date, while declined candidates still show their purge date. A hired candidate's profile shows the same "Kept: hired" label.

### 8.1 A clean Hired step

1. [ ] (iPhone, own email) Mark a test candidate whose email is yours **Hired** with a start date, untick "Close this role" and save. The header reads "Hired · starts …". This is your test hire for 8.4 to 8.7.
2. [ ] (iPhone) On a second role, hire someone with "Close this role" left ticked and finish the Filled close-out.

### 8.4 Start onboarding

1. [ ] (iPhone) On the second hire from 8.1, open **Overview → Onboarding → Start onboarding…** and pick the starter template. Skip one task with a reason, and tick the rest that are due before the start date (a new-hire task needs a note such as "done on paper"). The readout says **Ready**.
2. [ ] (iPhone) On your own-email test hire, start onboarding from the starter template and leave the new-hire tasks open.

### 8.5 Welcome page

1. [ ] (iPhone, own email) On your test hire, fill in the welcome details (arrival time, place, contact person, what to bring, schedule) and press **Send welcome**.
2. [ ] (iPhone, own email) Open the welcome email and tap the link. The arrival time, place, contact, what to bring and schedule read without sideways scrolling, with the new hire's tasks listed below.

### 8.6 The new hire's own tasks

1. [ ] (iPhone) On that welcome page, open the staff handbook and tick "I have read this"; fill in "Give your details", including an emergency contact; upload a photo to the upload task.
2. [ ] (Mac) Back as the hiring manager, the hire's profile shows the acknowledgement, the details and the photo in the Onboarding section.

### 8.7 Due tasks and reminders

The reminder job runs once each morning, between 8:07 and 8:12 church time, so these steps span a night.

1. [ ] (Mac, own email) Change the test hire's start date to 7 days from now (**⋯ More → Change start date**), keeping at least one new-hire task open. The next morning, a reminder email is in your inbox and on the profile's Activity. The **Needs you** home lists the hire under Onboarding with "N tasks due this week" and the start date.
2. [ ] (own email) Tick all of the hire's remaining tasks. The next morning, no reminder arrives.

## Epic 9: Hiring polish

### 9.1 Not yet opened

1. [ ] (iPhone, then Mac) Use the application from 7.17 step 2. On that role's list it shows "Not opened", and the Roles home shows "1 not opened" for the role. Open the profile and go back: the marker is gone and the count has dropped.

### 9.2 Who moved them

Covered by 7.14 step 1.

### 9.3 A note on a move or rating

1. [ ] (iPhone) Move a test candidate forward and type the note "strong phone call". On Activity it shows under that move.
2. [ ] (Mac) On the rating, tap **Add a note**, type a note, *then* choose a new rating. The note shows under the rating change on Activity.

### 9.4 Undo window on messages

1. [ ] (iPhone, own email) Send your own-email test candidate a message from the profile. It shows "Sending in m:ss" with **Cancel message** and **Send now**. Press Cancel message: it shows Cancelled, and no email arrives, even after 6 minutes.

(The message that goes after 5 minutes is covered by 5.5 step 2.)

### 9.5 Delivery detail

Needs "Before you start" step 2.

1. [ ] (iPhone) Make a test candidate with an address that will bounce, send them a message and press Send now. The message shows "Bounced: check the address", and **Needs you** shows "Message bounced" for them.
2. [ ] (Mac, own email) The decision message from 5.5 step 2 shows **Delivered**.

### 9.6 Suggest the message for the stage

1. [ ] (Mac) In a test role's **Setup**, on the Interview stage, set "Suggest after a move here" to the Next step template and save.
2. [ ] (iPhone) Move a test candidate to Interview. "Send Next step?" is offered, with Not now and "Open Next step". Tap Not now: the candidate's Activity shows no message sent.
