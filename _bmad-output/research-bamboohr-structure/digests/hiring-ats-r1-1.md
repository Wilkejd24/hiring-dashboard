# BambooHR Hiring (ATS): structural digest, round 1, part 1

- **Scope:** How BambooHR's Hiring / Applicant Tracking module is structured: objects, workflows, permissions, navigation and UX details. The goal is to decide what an in-house hiring tool should borrow.
- **Sources:** 37 public help-centre articles saved as plain text (ids 587638, 587643, 587651, 587653, 587655, 587657, 587664, 587666, 587668, 587670, 587848, 587875, 587876, 587877, 588004, 588063, 588066, 588067, 588068, 588069, 588070, 588071, 759942, 760075, 875030, 875031, 875032, 875033, 875056, 882011, 1127811, 1433198, 1487104, 1976009, 2068040, 2099129, 587299). URL pattern: `https://help.bamboohr.com/s/article/<id>`.
- **Accessed:** 2026-12-15 (captures already on disk; no live browsing).
- **Caveat:** Many articles have collapsible sections, such as "Status options", the placeholder lists and the FAQ answers. The captures kept only the headings for these, not the content. Those headings are listed under Gaps.

---

## 1. Objects, fields and relations

### Job opening
- Created from the Hiring tab with "New Job Opening". The setup is a multi-step wizard: Job information → Application Details → Job Pipeline → Automated Emails. A "Next: …" button moves between steps. [https://help.bamboohr.com/s/article/587638]
- **Job info fields:** Posting Title (free text for recruiting; the official job title is chosen later, on the offer letter), Job Status (required), Hiring Lead, Department, Employment Type, Minimum Experience, Compensation, Location, Job Description (rich text, no images) and Internal Job Code (never shown to candidates). Some dropdowns are filled from company settings. A star marks required fields. [https://help.bamboohr.com/s/article/587638]
- **Location model:** On Site, Hybrid or Remote. On Site and Hybrid pick from locations kept in Settings > Job Organization > Location. The address fills itself in and can only be edited centrally, and an edit there updates every posting. In the candidate list's location filter, Hybrid counts as On Site. For Remote no address is needed, unless a job board asks for one. [https://help.bamboohr.com/s/article/587638]
- **Job status values:** Draft, Open, On Hold, Filled, Canceled. Any status can follow any other (no enforced workflow). Only Open jobs appear on the careers site or embed, and only Open jobs count toward the plan's limit on openings. Closing is always manual; nothing closes a job automatically. Candidates can still be managed in any status. [https://help.bamboohr.com/s/article/587638]
- **Application Details:** A fixed list of standard application questions, each switched on with a checkbox and made required with a star. Custom "Additional Questions" can be added, and the custom questions have edit, revision history, delete and archive. A yes/no custom question can **auto-disqualify**: the admin maps an answer to a status, and the question then becomes required by default. There is also an optional EEO block (gender, ethnicity, veteran status), switched on by choosing a U.S. government job category. [https://help.bamboohr.com/s/article/587638]
- **Job Pipeline (per job, optional toggle):** New and Hired are fixed and cannot be moved or removed. Offer appears only after the first offer letter is sent. Up to 15 extra steps can be added from the company-wide status list in Settings > Hiring > Candidate Statuses. The pipeline shows counts per status on the job's overview page. [https://help.bamboohr.com/s/article/587638]
- **Automated emails (per job):** Up to 20 rules. Each rule has a trigger status, an email template, a delay (Immediately, which has a 10-minute grace period for cancelling, or 12, 24 or 48 hours after the status change) and a "From" display name, which can be any BambooHR user (name only). Replies from candidates land on the candidate's Emails tab, not with that user. If the job has disqualifying questions, the wizard suggests a matching auto-email, which can be dismissed. Choosing an interview template as the email adds the fields Interview Template, Interviewers and Meeting Organizer. [https://help.bamboohr.com/s/article/587638]
- Other operations on job openings: duplicate, edit and delete (only headings were captured). [https://help.bamboohr.com/s/article/587638]
- **Relations:** A job opening has one hiring lead, one creator, many collaborators, many candidates/applications, many scheduled emails, offers and job board postings. [https://help.bamboohr.com/s/article/587643] [https://help.bamboohr.com/s/article/587848] [https://help.bamboohr.com/s/article/2099129]

### Candidate vs application
- A candidate's identity is their **email address**. One person who applies to several jobs is one candidate. The cross-job list shows "(#) jobs", which opens the details for each job. [https://help.bamboohr.com/s/article/882011]
- In practice the "candidate profile" is a per-job application record. Moving a candidate to another job **creates a new profile and archives the old one**. The archived profile is read-only (no comments, emails, rating changes, offers, hiring or edits), is left out of search, and is reached from the active profile's sidebar ("Moved to"). [https://help.bamboohr.com/s/article/588004]
- When moving, you choose what to copy (Emails, Comments, Application Questions), and the copies also stay on the old profile. The "why moving" note is required by the form and shows on the new profile. Copied custom questions are visible only to users with Manage Job Openings, and they are not shared with collaborators. [https://help.bamboohr.com/s/article/588004]
- Candidates can be added manually as well as by applying. The detail of manual entry was collapsed in the capture. [https://help.bamboohr.com/s/article/587666]
- Anti-spam limit: a job stops accepting applications from the same name and phone number after 5 applications within 6 months. [https://help.bamboohr.com/s/article/587666]
- Profile data shown on mobile: application date and time since applying, star rating, quick contact (call, text, email), current status and who last changed it, resume and optional cover letter, a count of answered custom questions, and the enabled standard fields. [https://help.bamboohr.com/s/article/875031]

### Candidate status
- The status list is company-wide (Settings > Hiring > Candidate Statuses). Each job's pipeline picks a subset of it. [https://help.bamboohr.com/s/article/587638]
- Statuses come in two groups. **Active** statuses ("in the running") form the funnel. **Inactive / disqualified** statuses form a "Not Hired Because…" group. Creating a custom inactive status is the suggested workaround for cases like "already an employee". [https://help.bamboohr.com/s/article/587653] [https://help.bamboohr.com/s/article/875056] [https://help.bamboohr.com/s/article/1127811]
- Statuses named in the articles: New, Hired/Hire, Offer, Offer Signed. Any other defaults were in a collapsed section. [https://help.bamboohr.com/s/article/587638] [https://help.bamboohr.com/s/article/760075]
- Auto-disqualified candidates are first placed in New (so reports count them) and then moved straight to the chosen status. [https://help.bamboohr.com/s/article/587651]
- The Hire status is greyed out if the candidate already exists as an employee, which prevents duplicate employee records. [https://help.bamboohr.com/s/article/587653]

### Rating
- Stars are set directly in the overview table or on the profile, and setting a rating offers an optional comment. A rating change is a position-specific history event. On mobile, the list can be sorted by rating. [https://help.bamboohr.com/s/article/587643] [https://help.bamboohr.com/s/article/587655] [https://help.bamboohr.com/s/article/875056]

### Comments / notes and history
- The Notes tab has threaded comments (top-level comments and replies) and attachments through a paperclip. Users can edit their own comments, which then show an "Edited" label, and editing sends no notification. There is a "Quick comment" button that works from anywhere on the profile. Comments are internal and never shown to the candidate. [https://help.bamboohr.com/s/article/587655]
- When a candidate is hired, comment attachments move to the employee's Documents > "Resumes and Applications" folder. The comments themselves **do not** carry over; they stay on the candidate profile. [https://help.bamboohr.com/s/article/587655]
- History timeline. **Candidate-level events** show on every job's profile: added to a job (applied or added manually), offer sent, offer signed, hired, moved from/to a job, added to or removed from a talent pool. **Position-level events**, which can carry a comment: status set, rating set. The "All" tab merges comments and history in reverse date order. [https://help.bamboohr.com/s/article/587655]

### Collaborators and hiring lead
- The hiring lead is usually the hiring manager. It can be any employee who has any BambooHR access, even without ATS rights, and the role grants them view and edit rights on all candidates for that job. It cannot be a non-employee user. [https://help.bamboohr.com/s/article/587638]
- Collaborators are added with the people icon on the job page. The admin chooses which application data collaborators may see. Collaborators can be active employees with access or non-employee users. There is an optional "you've been added" email, and a per-collaborator envelope toggle turns notifications on or off. [https://help.bamboohr.com/s/article/587848] [https://help.bamboohr.com/s/article/587670]

### Talent pools
- Pools live in Hiring > Talent Pools and are created with "+ New Talent Pool" (name, icon, description). Adding and removing a candidate is logged in their history. The sections on access and collaborators for pools were collapsed. [https://help.bamboohr.com/s/article/1433198] [https://help.bamboohr.com/s/article/587655]

### Offer letter
- **Template** (Settings > Hiring > Offer Templates; can be duplicated): template name (internal), attached files, offer letter body (rich text with placeholders), offer email subject, offer email body (with placeholders), and a preview. [https://help.bamboohr.com/s/article/759942]
- **E-signature rules:** The candidate can sign alone, or sign first with other named signers after them. A manager cannot be a signer, because the candidate has none yet. Documents that autofill employee fields cannot be attached (they are greyed out). [https://help.bamboohr.com/s/article/759942]
- **Creating an offer from a profile** ("Create Offer Letter", found under the status list): check the home email, choose a template, fill in Job Info and Compensation (which feed the placeholders; the job title comes from the employee field lists), attach files, and pick a "Who to Contact" person, whose photo and contact details appear in the letter (employees only). Then "Preview Offer & Send" or "Save Draft". [https://help.bamboohr.com/s/article/760075]
- **Offer tab:** A timeline with a timestamp for each step and a count of how many times the candidate viewed the offer. Actions: view, revise, cancel. Once signed, the status becomes Offer Signed, cancelling is no longer possible, and "See Signed Offer" shows a PDF with an audit certificate (request and sign times, names and emails, IP addresses, unique document ID). [https://help.bamboohr.com/s/article/760075]
- On the job listing, a callout reports offers that are drafted or sent ("View Offers" lists them when there are several), and an icon marks candidates who have a draft or sent offer. [https://help.bamboohr.com/s/article/760075]
- Emails: the candidate gets a link to view the offer and, once they accept, a congratulations email with the signed PDF attached. The sender is notified when the offer is signed. [https://help.bamboohr.com/s/article/587670]
- Revising an offer, sending a new one and rescinding one are covered in sections that were collapsed. [https://help.bamboohr.com/s/article/760075]

### Email templates, placeholders, automated emails
- Templates live in Settings > Hiring > Email Templates. Fields: Template Name (internal), Attach Files, Subject, Message (rich text, images allowed) and placeholders. [https://help.bamboohr.com/s/article/588068]
- Seven templates come preinstalled: Application Confirmation, Phone Conversation Request, Invitation to In-Person Interview, Regret to Inform (three variants: Applicant, Interviewed, International) and Request for References. All can be edited or deleted, and deletion cannot be undone, except that the Application Confirmation can be edited but not deleted. [https://help.bamboohr.com/s/article/588069]
- Placeholders (merge fields) work in both the subject and the body. They are inserted with a click or by dragging from a side panel, and can be used from the profile, the overview table and Settings. A preview shows the resolved values. The actual placeholder list was collapsed. [https://help.bamboohr.com/s/article/588070] [https://help.bamboohr.com/s/article/588068]
- Templates have no CC. All email threads are visible to anyone with access to the job. [https://help.bamboohr.com/s/article/588068]

### Scheduled email
- "Send Later" offers a date plus one of three slots: Morning 9:00, Afternoon 13:00, Evening 17:00. The time zone comes from the sending user's company location, or from their home address if they are remote. On the current day, only slots more than an hour ahead are offered. [https://help.bamboohr.com/s/article/588071] [https://help.bamboohr.com/s/article/875033]
- Scheduled emails sit at the top of the candidate's email stream and in a job-level "Scheduled Emails" list. Each has Send Now, Reschedule and Cancel Send. They go out whatever happens to the candidate or job in the meantime. [https://help.bamboohr.com/s/article/588071] [https://help.bamboohr.com/s/article/875033] [https://help.bamboohr.com/s/article/588066]

### Email delivery statuses
- On its way; Delivered, not yet opened; Opened [date], with a tooltip showing delivery time; Failed to Send, whose tooltip gives the reason: Bounced, Unsubscribed or Dropped (the provider is blocking it and delivery will be retried). Failed or unopened emails cannot be resent; a new email has to be sent. Opens are tracked with a pixel, so some providers under-report them. [https://help.bamboohr.com/s/article/588071]

### Interview self-scheduling
- Setup in Settings > Hiring: Calendar & Video Access (Google or Zoom) and Interview Templates (new, edit, duplicate, delete), which hold preset scheduling details. [https://help.bamboohr.com/s/article/1976009]
- Interview objects: template, interviewers, meeting organizer (owns the calendar event and video link), the invitation email with a self-schedule-link placeholder, and attendee confirmation states (a question mark until confirmed, then a checkmark). A warning appears if an interviewer has not synced a calendar, with an option to send them a sync request. [https://help.bamboohr.com/s/article/1976009]

### Background checks
- An FAQ refers to a partner called Turn and covers drug tests, MVR lookback, contractor support, turnaround time and SOC 2. All answers were collapsed, so there is no data model to report. [https://help.bamboohr.com/s/article/2068040]

### Job boards and careers site
- Careers site: the BambooHR URL plus `/careers/`. It lists all Open jobs, uses the company logo and primary colour, and has social share buttons. [https://help.bamboohr.com/s/article/587668]
- An embed code for the company's own website is available from "Get Embed Code" on the Hiring tab. It cannot be customised in-product. [https://help.bamboohr.com/s/article/587664]
- Share modal: choose a source from the company's configured candidate sources (or add one), which produces a unique tracked URL for attribution. You can also post directly to LinkedIn, Facebook or Twitter. [https://help.bamboohr.com/s/article/587657]
- The Job Boards tab on each opening lists Indeed & Glassdoor, ZipRecruiter, LinkedIn and SEEK (AU/NZ only). Uninstalled boards show an install or billing option. Each board card shows its posting state, a link to the posting, and metrics: Views, Applicants, Days Active, Days Remaining and Total Spend, plus statistics from earlier postings. [https://help.bamboohr.com/s/article/2099129]

### Reports
- There are five standard ATS reports. Those named here: Candidate Sources, Candidate Funnel, Candidates by Race and Gender, and Candidates by Veteran Status and Gender. The articles disagree on custom reports: some say an ATS dataset supports custom reports, others say it does not. [https://help.bamboohr.com/s/article/587875] [https://help.bamboohr.com/s/article/1127811] [https://help.bamboohr.com/s/article/587876]
- **Sources:** Source is detected from the posting URL, partner XML feeds, the embed or the referrer, and falls back to "Other". The report shows a bar per status with each source's share, a "Not Hired Because…" breakdown (top 3 inactive statuses), Posting Views, and a table view showing the funnel per source. Exports leave out custom statuses. [https://help.bamboohr.com/s/article/587875]
- **Funnel (per job):** Posting Views, Total Candidates (with average per day) and average candidate age. The active workflow runs from New to Hired and can be edited inside the report. For each status it shows average days since applying, count, % of total, and how many dropped to inactive. A disqualified breakdown follows. Time to hire and conversion appear after the first hire; before that, the department average is shown. [https://help.bamboohr.com/s/article/1127811]
- **EEO reports:** Filter by application date and by job. They show a gender donut, bars by race or veteran status, and a table of totals against hires. Answers cannot be overridden (Department of Labor rule), and deleting a candidate deletes their answers. [https://help.bamboohr.com/s/article/587876] [https://help.bamboohr.com/s/article/587877]
- Each job page can export the job's candidate data. [https://help.bamboohr.com/s/article/587643]

---

## 2. Key workflows

- **Create opening:** Hiring tab → New Job Opening → job info → application questions and EEO → pipeline steps → automated emails → save. If the status is Open, saving goes straight to the Job Boards tab. If not, the user is told the job must be Open before it can be posted, and is offered a way to change the status. [https://help.bamboohr.com/s/article/587638] [https://help.bamboohr.com/s/article/2099129]
- **Publish:** An Open job appears at once on the careers site and in the embed. To share it, choose a source to get a tracked link or post to social. To push it to a job board: Job Boards tab → "Yes, Post Job" → fill in board-specific fields → confirm. [https://help.bamboohr.com/s/article/587668] [https://help.bamboohr.com/s/article/587657] [https://help.bamboohr.com/s/article/2099129]
- **Apply:** The candidate fills in the form and submits it, and an automatic confirmation email is sent from an editable template. The job creator and hiring lead get a "new candidate" email, with a LinkedIn link when one was given. Auto-disqualified applicants do not trigger that email. [https://help.bamboohr.com/s/article/587666] [https://help.bamboohr.com/s/article/587670]
- **Review:** Job overview → pipeline counts (click one to filter) → table with inline rating and status and a row menu for resume, comment and email. The cross-job Candidates list adds Last Email and a menu (resume, website, profile, comment, schedule interview, email, move, delete). [https://help.bamboohr.com/s/article/587643] [https://help.bamboohr.com/s/article/882011]
- **Status change:** Change it inline in a table or on the profile, with an optional comment. The change is logged in history. Collaborators are emailed **only if a comment was added**. Any automated email for the new status is scheduled according to its delay rule. Bulk updates with a comment send a single notification. [https://help.bamboohr.com/s/article/587651] [https://help.bamboohr.com/s/article/587655]
- **Interview:** Profile → Interviews tab → Send a Self-Scheduling Link → choose a template → set interviewers and organizer → preview the booking page → write the email with the link placeholder → send. The candidate picks from free slots on a booking page, and the event is created on the organizer's calendar, which then sends the invites. Deleting an interview offers a cancellation email. Edits are made in the external calendar and sync back. [https://help.bamboohr.com/s/article/1976009]
- **Offer:** Create Offer Letter → template → job and compensation details → preview and send (or save a draft) → the Offer tab tracks it → the candidate e-signs → status becomes Offer Signed → the sender is emailed → "Hire [name]". [https://help.bamboohr.com/s/article/760075]
- **Hire to employee:** Set the status to Hire → "Add New Employee", with a checkbox to close the opening and remove the public posting (untick it when hiring several people; free boards can take 2-3 days to drop the post) → an Add Employee form pre-filled from the candidate → optionally "Save & Create New Hire Packet". [https://help.bamboohr.com/s/article/587653] [https://help.bamboohr.com/s/article/587299]
- **What carries over:** Candidate fields pre-fill the employee form. The signed offer and comment attachments go to Documents > Resumes and Applications. Comments do not carry over. Offer files may be sent again during onboarding. [https://help.bamboohr.com/s/article/587653] [https://help.bamboohr.com/s/article/760075] [https://help.bamboohr.com/s/article/587655] [https://help.bamboohr.com/s/article/759942]
- Recommended practice: people hired outside the ATS should still be added as candidates and then hired, so that they appear in reports. [https://help.bamboohr.com/s/article/587299]

---

## 3. Permission hints

- The hiring lead gets full view and edit rights on that job's candidates, even without wider ATS access. [https://help.bamboohr.com/s/article/587638]
- Collaborators can manage all of a job's candidates, but the admin chooses which application data they see. [https://help.bamboohr.com/s/article/587848]
- Only the hiring lead and job creator receive new-applicant emails; collaborators do not. Everyone attached to the job receives comment and status emails, but only when a comment is added. [https://help.bamboohr.com/s/article/587848]
- Anyone who can view a candidate can email them and can see every email thread for them. [https://help.bamboohr.com/s/article/588071] [https://help.bamboohr.com/s/article/588068]
- The hiring lead, collaborators and anyone else with access to the job can comment. Comments are never shown to the candidate. [https://help.bamboohr.com/s/article/587655]
- Access-level permissions mentioned: "Manage Job Openings (and Candidates)", "Send and Manage Offer Letters" (which also needs Manage Job Openings), Settings > Hiring access (needed to make offer templates) and "Purchase Premium Job Ads" (needed for LinkedIn and SEEK). [https://help.bamboohr.com/s/article/760075] [https://help.bamboohr.com/s/article/759942] [https://help.bamboohr.com/s/article/2099129]
- The Interviews tab is visible to the Account Owner, Full Admins and custom users with permission to manage job openings. [https://help.bamboohr.com/s/article/1976009]
- Account Owners and Full Admins see all reports. Users with Manage Job Openings see the ATS reports. [https://help.bamboohr.com/s/article/587875] [https://help.bamboohr.com/s/article/1127811]
- Copied custom answers on a moved candidate are visible only to users with Manage Job Openings. [https://help.bamboohr.com/s/article/588004]

---

## 4. Navigation

- **Hiring tab:** sub-tabs Job Openings, Candidates and Talent Pools. Top-right actions: New Job Opening, View Careers Website, Get Embed Code. [https://help.bamboohr.com/s/article/587638] [https://help.bamboohr.com/s/article/587668] [https://help.bamboohr.com/s/article/587664] [https://help.bamboohr.com/s/article/1433198]
- **Job openings list:** columns for candidate count, hiring lead, created date and status. Search by name, department, location or hiring lead. [https://help.bamboohr.com/s/article/587643]
- **Job opening page:** edit info, collaborators (people icon), share link, settings (gear icon), reports (Sources, Funnel), export, pipeline strip, candidate table, Scheduled Emails list and a Job Boards tab. [https://help.bamboohr.com/s/article/587643] [https://help.bamboohr.com/s/article/587657] [https://help.bamboohr.com/s/article/2099129] [https://help.bamboohr.com/s/article/588071]
- **Candidate profile tabs:** Notes (comments, history, All), Emails, Interviews, and Offer (which appears once an offer is sent). Also a status dropdown with "Create Offer Letter" under it, quick-action buttons for comment and email, an action menu (Move Candidate), and a right sidebar linking archived profiles. [https://help.bamboohr.com/s/article/587655] [https://help.bamboohr.com/s/article/588066] [https://help.bamboohr.com/s/article/1976009] [https://help.bamboohr.com/s/article/760075] [https://help.bamboohr.com/s/article/588004]
- **Settings > Hiring:** Candidate Statuses, Email Templates, Offer Templates, Interview Templates, Calendar & Video Access and Candidate Sources. [https://help.bamboohr.com/s/article/587638] [https://help.bamboohr.com/s/article/588068] [https://help.bamboohr.com/s/article/759942] [https://help.bamboohr.com/s/article/1976009] [https://help.bamboohr.com/s/article/587657]
- **Mobile app ("BambooHR Hiring"):** Home (openings or all candidates, plus search) → Opening (candidate list and Job Info tab) → Candidate (Info, Notes and Emails tabs; Scheduled sub-tab). Settings (gear icon) offers Face ID, feedback, support and logout. [https://help.bamboohr.com/s/article/875030] [https://help.bamboohr.com/s/article/875056] [https://help.bamboohr.com/s/article/875031] [https://help.bamboohr.com/s/article/875032] [https://help.bamboohr.com/s/article/875033]

---

## 5. Small UX details worth copying

- A dot marks candidates that nobody has viewed yet. Each opening shows a highlighted count of new candidates. [https://help.bamboohr.com/s/article/875056]
- Each row shows the time since the candidate applied. Each job shows its open date and how long it has been open. [https://help.bamboohr.com/s/article/875056]
- By default the candidate list shows only active candidates, with a filter for Active vs Disqualified and sorting by application date, last update, name, rating or status. [https://help.bamboohr.com/s/article/875056]
- The status display shows **who last changed it**. [https://help.bamboohr.com/s/article/875031]
- A comment prompt appears right after a rating or status change. Notifications fire only when a comment is added, which keeps email noise down. [https://help.bamboohr.com/s/article/587655]
- Immediate automated emails wait 10 minutes so they can still be cancelled. Scheduling uses three named slots instead of free time entry. [https://help.bamboohr.com/s/article/587638] [https://help.bamboohr.com/s/article/588071]
- Reply-by-email threading: each outbound email uses a unique reply-to address per candidate. Replies are posted to the profile and forwarded to the sender, who can answer from their own mail client and still have the reply logged. Candidates must write above a "##" marker. [https://help.bamboohr.com/s/article/588067] [https://help.bamboohr.com/s/article/588071]
- Delivery status on every email, with reasons in a tooltip. [https://help.bamboohr.com/s/article/588071]
- Bulk select with a "select all N in this job" option once results run past 25 per page. Bulk actions: update status, move, delete. [https://help.bamboohr.com/s/article/588063]
- Clicking a pipeline count filters the table to that status. [https://help.bamboohr.com/s/article/587643]
- The offer view counter, timestamped offer timeline and signature audit certificate. [https://help.bamboohr.com/s/article/760075]
- The disqualifying-question wizard suggests an auto-email for the disqualified status. [https://help.bamboohr.com/s/article/587638]
- Source-tagged share links are generated from a dropdown of sources. [https://help.bamboohr.com/s/article/587657]
- The Hire step disables itself when the person is already an employee, which prevents duplicates. [https://help.bamboohr.com/s/article/587653]
- On mobile, tapping a phone number or email address in notes opens a call or the mail app. [https://help.bamboohr.com/s/article/875032]

---

## 6. Admin-only or not publicly visible

- Default candidate statuses and the "Status options / Custom candidate statuses" content were collapsed and not captured. [https://help.bamboohr.com/s/article/587651]
- The full lists of email placeholders and offer placeholders were collapsed. [https://help.bamboohr.com/s/article/588070] [https://help.bamboohr.com/s/article/759942]
- What data collaborators can be given access to was collapsed. [https://help.bamboohr.com/s/article/587848]
- Talent pool membership and permissions, and bulk Update/Move/Delete details, were collapsed. [https://help.bamboohr.com/s/article/1433198] [https://help.bamboohr.com/s/article/588063]
- Steps for revising, resending or rescinding an offer, and the candidate's view of the offer, were collapsed. [https://help.bamboohr.com/s/article/760075]
- The rule for what happens when a status used by an automated email is deleted was collapsed. [https://help.bamboohr.com/s/article/587638]
- Candidate list search, filters and saved custom filters were collapsed. [https://help.bamboohr.com/s/article/882011]
- The access-level builder ("What can People with this Access Level do?") is admin-only; only the permission names appear. [https://help.bamboohr.com/s/article/760075]
- Limits on the number of openings depend on the plan, and buying more is done by the admin. [https://help.bamboohr.com/s/article/587638] [https://help.bamboohr.com/s/article/1487104]

## Gaps / could not find

- The default status names apart from New, Offer, Offer Signed and Hire(d), and whether statuses can be reordered or renamed globally.
- The fields on a Candidate Status (for example colour, or an active/inactive flag) and how the status group is chosen when a status is created.
- The list of standard application questions (only the "Basic information" fields are mentioned, without names).
- The placeholder names for email and offer templates.
- The data model for background checks (the Turn integration): order flow, statuses, and where results appear.
- The fifth standard ATS report (presumably a job-level or other report; it is not named in these files).
- What the job and candidate export contains.
- The contradiction over custom ATS reports: 587876 and 587877 say no, while 587875 and 1127811 mention an ATS dataset for custom reports.
- Whether rejection emails go out automatically when a job is marked Filled (the FAQ answer was collapsed). [https://help.bamboohr.com/s/article/1487104]
- The fields on the Add Employee form that the candidate pre-fills (only "part of the form" is stated).
- The candidate-side apply form layout and its resume parsing (not described).
