---
title: 'Competitive research: what BambooHR's help centre shows about its structure'
type: 'competitive'
topic: 'BambooHR product structure, from its public help centre'
decision: 'What our in-house church hiring dashboard, and any later HR tool, should borrow from BambooHR, and what it should not build'
source: 'native run: public help.bamboohr.com pages, signed out, 2026-12-15'
status: final
preset: 'standard'
validation: 'normal'
created: '2026-12-15'
updated: '2026-12-15 (decisions recorded)'
---

# What BambooHR's help centre teaches us about building our own

**Decision this research serves:** what our in-house hiring dashboard, and any later HR tool, should borrow from BambooHR, and what it should not build.

**Companion files in this folder:**

- [structure-map.md](structure-map.md): BambooHR's modules, objects, access levels, navigation and workflows in detail.
- [ats-comparison.md](ats-comparison.md): the feature-by-feature comparison with our hiring dashboard.
- [claims.md](claims.md): the research ledger.
- [digests/](digests/): the cited reading notes behind every claim.

---

## Executive summary (plain language)

**What I looked at.** BambooHR's public help centre has 199 topics and about 594 public articles [1][2]. I mapped all of them by title. I read about 100 in full, mostly on hiring, onboarding, the employee record and permissions. I did not sign in, so admin-only articles were out of reach. Those include the full permission builder and the default stage names. Where that leaves a gap, I say so.

**What BambooHR is.** It is one employee database with many modules attached: hiring, onboarding, time off, time tracking, performance, payroll, benefits, compensation and surveys [1][4][9]. Everything hangs off the **employee profile**. Hiring is the doorway into it: when you mark a candidate Hired, BambooHR creates the employee record from the application [18].

**How our hiring dashboard compares.** On hiring itself we are in good shape. We already have most of what matters to a church that makes two or three hires a year:

- roles with custom stages;
- one profile per candidate, with notes and a rating;
- message templates and a "nobody left hanging" check;
- a public application with an acknowledgment;
- an export of the whole system.

We also have things BambooHR does not show publicly:

- the committee writeup with a private share link, and the committee and consistory votes;
- the background-check gate for roles that work with minors;
- retention with automatic purge, and legal hold.

BambooHR's help centre shows none of these, and its background checks come from a partner [29]. Most of what BambooHR has and we lack serves companies that hire at volume: job boards, interview self-scheduling, automatic rejection questions, diversity (EEO) reports, offer letters with e-signature and a mobile app [13][28][32][35].

**What is worth borrowing now.** A handful of small touches, each a day or two of work:

- a marker on candidates nobody has opened yet;
- showing who last moved a candidate, and when;
- asking for a comment at the moment someone changes a stage;
- a short "undo" window before a decision email goes out;
- one clean **"Hired → start onboarding"** step that closes the role and carries the right information forward.

**What is worth building next.** BambooHR's onboarding is the strongest idea for us, and it is not much work. A new hire gets a simple welcome page before day one: when to arrive, where, who to ask for, what to bring, a short first-day schedule, and a few forms to fill in. Meanwhile the staff get a checklist with due dates counted from the start date [42][43][48]. For a church, this could be one small initiative that starts from our "Hired" state.

**What not to build.** Payroll, benefits enrollment, tax filing, time clocks and performance reviews. These are large, heavily regulated or both. A church of our size is better served by buying them or keeping its current provider. Our own PRD already says "never" to payroll, benefits and a full HR system.

**Decided 2026-12-15** (scope replaced 2026-12-23, see the decision table)**:** hiring plus onboarding only; onboarding planned now as Epic 8; offer letters stay in Word; stage emails are suggested, never sent automatically; replies keep going to the sender; a hire's record is kept out of the applicant purge until the lawyer answers. See [Decisions made](#decisions-made-hiring-manager-2026-12-15-relayed-by-bmad-hq).

**The questions as they were put** (details in [Decisions for the hiring manager](#decisions-for-the-hiring-manager)):

1. How far beyond hiring "in-house alternative" should go.
2. Whether to start onboarding now or after the first real hire.
3. Whether to add simple offer letters.
4. Whether stage changes should send emails automatically or only suggest them.
5. Whether candidates' email replies should land in the app.

---

## Findings

### 1. The shape of the product

- **One employee database, many modules.** The catalogue's top-level topics are:
  - Hiring, Onboarding and Offboarding
  - Time Off
  - Time & Attendance
  - Performance Management
  - Payroll
  - Benefits Administration and Benefits Tracking
  - Compensation and Job Structure
  - Employee Experience (surveys, community, recognition)
  - Documents and E-Signatures
  - Reporting
  - Setup and HR Admin
  - Access Levels
  - Approvals and Workflows
  - Partner Integrations, by far the largest at 155 articles

  Separate guides cover employees, managers and the mobile app [1].
- **The employee profile is the centre.** It is a set of tabs: Personal, Job, Time Off, Documents, Benefits, Performance, Emergency, Notes, Training, Onboarding/Offboarding, plus add-on tabs for timesheets and pay [4].
- **Profile data is built from fields, tables and tabs.** Custom fields, tables and tabs extend a standard library [5].
- **History is kept in dated tables.** Job, employment status and compensation are stored as dated rows, with the newest row current [6]. This is the key data-model idea for any employee record: you never overwrite a job change, you add a dated row.
- **Employment status is a fixed Active / Inactive switch** [56].
- **Hiring is the entry point to employment.** BambooHR advises adding even people hired outside the ATS as candidates first, so that reports stay complete [41].
- **Package placement.** Hiring and onboarding are in every package; the cheapest caps open jobs at 5. Performance and community start one tier up, and compensation and dashboards are top tier only [9].

### 2. Hiring (ATS): objects and workflow

- **Job opening:**
  - Setup is a four-step wizard: job information, application questions, pipeline, automated emails [13].
  - Its status is Draft, Open, On Hold, Filled or Canceled, with no enforced order. Only Open jobs are published, and closing is always manual [13].
  - Each opening has one **Hiring Lead**, a creator, and any number of **collaborators**, who can include people who are not employees [13][20].
- **Pipeline:**
  - Statuses come from one company-wide list, and each job picks up to 15 extra steps between the fixed New and Hired [13].
  - Statuses fall into two groups: active ("in the running") and inactive ("not hired because…"). The inactive group feeds the funnel and reason reports [34].
  - Offer and Offer Signed appear when an offer is sent and when it is signed [27].
- **Candidate versus application:**
  - A person is identified by email address. Each job has its own candidate profile [15].
  - Moving someone to another job creates a new profile and freezes the old one read-only, with a required reason [16].
- **On the candidate profile:**
  - Star ratings with an optional comment [19].
  - Threaded internal comments with attachments [19].
  - A history timeline of status, rating, offer, hire and move events [19].
  - Tabs for Notes, Emails, Interviews and Offer, the last appearing once an offer is sent [19][27][28].
- **Emails:**
  - Templates use merge placeholders, and seven come built in [24][25].
  - Each job can have up to 20 rules that send a template when a candidate reaches a status. A rule can wait 12, 24 or 48 hours, and an "immediate" one waits 10 minutes so it can be cancelled [13].
  - Manual emails can be scheduled into three daily slots [22].
  - Every email shows its delivery state: on its way, delivered, opened, or failed with a reason [22].
  - Candidates' replies come back into the profile through a unique reply address [23].
- **Offers:**
  - A template holds the letter, the email and any files [26].
  - Each offer is tracked step by step, including how many times the candidate viewed it [27].
  - The candidate signs electronically, and the signed PDF carries an audit certificate [27].
- **Hire:**
  - Setting the status to Hire opens "Add New Employee", pre-filled from the application.
  - A checkbox closes the opening and takes down the posting.
  - Hire is disabled if the person is already an employee [18].
  - Comment attachments move to the employee's documents [19].
- **Reach and volume tools:**
  - a careers page and an embed code [31];
  - share links tagged by source [30];
  - paid job-board posting with per-board stats [32];
  - interview self-scheduling through Google or Zoom calendars [28];
  - background checks through a partner [29];
  - talent pools [36];
  - bulk status changes [37];
  - a separate hiring mobile app [38][39].
- **Day-to-day flow.** The job page lists candidates with inline rating and status [14]. A status change can carry a comment and is logged [17]. The Hiring Lead and the job's creator are emailed about each new applicant [21]. The candidate applies through a public form and gets an automatic confirmation [40].
- **Reports:**
  - Sources and Funnel: counts per stage, average days and drop-off [33][34].
  - Two U.S. diversity (EEO) reports [35].
  - The articles disagree on whether custom hiring reports are possible (low confidence either way).

### 3. Permissions

- **Access levels.** The public pages name the access levels Account Owner, Full Admin, Payroll Admin, Manager, Employee and Custom, plus non-employee users [3][8].
- **How access is granted.** It is granted tab by tab and field by field, as view or edit. A manager level reaches direct reports, or direct and indirect reports [7].
- **Some powers are granted per object, not per level.** These are the important part for us [3]:
  - **Hiring Lead:** full rights on one job's candidates and nothing else.
  - **Shared job:** an employee sees only resumes unless the sharer allows more.
  - **Shared report or file:** grants view access to just that item.
- **Hiring rights.** Anyone who can see a candidate can email them [22]. Only the Hiring Lead and the job's creator are emailed about new applicants. Collaborators are emailed about a change only when it comes with a comment, which keeps noise down [20].
- **Behind sign-in.** The full permission builder is not public, so its exact list is a gap.

### 4. Onboarding and offboarding

- **New Hire Packet: a self-service welcome page.** It is sent from the Add Employee step [42]. It holds:
  - a welcome message and an optional video;
  - when and where to arrive, who to contact, and tips such as parking and dress;
  - up to 9 "get to know you" questions, shared with colleagues;
  - up to 10 first-day schedule items [43];
  - personal details the hire fills in, such as address, emergency contacts and photo [46];
  - tasks assigned to the new hire, such as signing or uploading a document [42].
- **Packet timing:**
  - The hire needs no account to complete it. Temporary access ends when the packet is done, and real login starts on the hire date [47].
  - It sends at once if the hire date is today or later, the next day if the date has passed, and not at all if the date is more than 14 days past [42].
  - Reminders go out 2 weeks, 1 week and 3 days before the start [45].
  - Colleagues get a welcome email on day one [45].
- **The new hire's side.** The hire steps through the packet page by page, on a phone if they like, and ends on a confirmation screen with the first-day details [44]. BambooHR describes the whole sequence, from opening a job to sending the New Hire Packet, as one onboarding process [57].
- **Onboarding checklist:**
  - Built from task lists in a template. Each task has one assignee, a due date counted from the hire date, optional attachments or signature documents, and eligibility filters [48].
  - Activating onboarding copies the template onto the person, and that copy can be edited for them alone [49].
  - Assignees work tasks from email or an in-app inbox, and completed tasks record who finished them and when [50][51].
  - Offboarding uses the same structure, counted from the termination date [48].
- **Documents versus files:**
  - Company-wide **files** are things like handbooks.
  - **Documents** are per-employee folders that features fill automatically: hiring material, signed documents and uploads [52].
  - E-signature works from PDF or Word templates with employee placeholders [53].
  - A report tracks who has signed [54], and each signature keeps an audit trail [55].
- **Pitfalls BambooHR warns about** [41][42][45]:
  - a missing hire date blocks every email;
  - a work mailbox that does not exist yet makes the welcome email bounce;
  - a late packet skips the colleague welcome.

### 5. Navigation

- **A left sidebar of tabs, shaped by what each user may see.**
  - Everyone gets Home, My Info and Files, plus People where it is enabled.
  - Managers add Reports.
  - Admins add Settings.
  - Hiring appears for an ordinary employee only when a job is shared with them [3].
- **Home is a page of widgets** in three groups: personal, company and admin [10].
- **Approvals reach the approver from many places**, including email, an inbox, the mobile app, a calendar and the home feed [11].
- **Settings hold the shared lists.** Hiring lists live under Settings > Hiring: statuses, email templates, offer templates, interview templates and sources [13][24][26][28][30]. Job architecture lives under Settings > Job Organization: profiles, locations, departments and teams [12].

---

## Contrary evidence and limits

- **Signed-out view only.** Admin-only articles, including the permission builder, default stage names and placeholder lists, were not read. Many public articles also hide detail in collapsed panels that the capture did not open. The map is therefore right about the *shape* and incomplete on settings detail.
- **Help-centre text describes intent, not experience.** I did not try the product, and this run did not read customer reviews. The earlier [ATS research](../research-applicant-tracking-system-features/research-applicant-tracking-system-features.md) reports reviewers calling BambooHR's reporting basic and its search weak, at low confidence.
- **Our advantages are partly an absence of evidence.** The public help centre shows no retention schedule, automatic purge or legal hold for candidates, and no committee-vote workflow. BambooHR may offer these behind sign-in or through partners. Read "they don't have it" as "they don't document it publicly".
- **Buy versus build is still open.** The prior research put a commercial tool at about $1,000–$3,000 a year. BambooHR's cheapest package caps open jobs at 5 [9], which is plenty for a church. The case for building rests on the church-specific steps, control of the data, and the planned HR expansion. This research does not change that balance; it narrows what the expansion should be.

---

## Recommendations

### A. Quick wins for the hiring dashboard

None of these needs a new data model. Sizes: **S** is about a day, **M** is two to four days. Full candidate stories are in [ats-comparison.md](ats-comparison.md#candidate-stories).

| # | Candidate story | Size | Borrowed from | Notes |
|---|---|---|---|---|
| QW-1 | **Not yet opened.** Mark candidates no staff member has opened yet; show a count per role. | S | Unviewed dot and new count [38] | Feeds the Needs-you home (Epic 7). Needs a per-user "seen" record, or one shared "first opened at" field. |
| QW-2 | **Who moved them.** Show who last changed the stage and when, beside the stage. | S | Status shows who changed it [39] | The data is already in the access log and history. |
| QW-3 | **Say why at the moment of change.** After a stage change or a rating, offer an optional one-line comment that goes to the timeline. | S | Comment prompt after a change [19] | Check against the Epic 7 story "Forward moves without a typed reason": keep it optional. |
| QW-4 | **Undo window on decision emails.** Hold decline and decision messages for a few minutes, with "Cancel send". | M | 10-minute grace on immediate emails [13] | Prevents the worst mistake: an unrecallable "no" to the wrong person. |
| QW-5 | **Suggest the message for the stage.** When a candidate moves to a stage that has a matching template, pre-fill that template in the send dialog. Never auto-send. | M | Status-triggered emails [13] | Keeps the human in the loop (see decision 4). |
| QW-6 | **Delivery detail.** Show "delivered" or "bounced: check the address" on each message, from the email service's webhooks. | M | Delivery states [22] | Supports OKR-1 and OKR-2 directly: a bounced acknowledgment is a candidate left hanging. |
| QW-7 | **Clean Hired step.** On Hired, ask for the start date, offer "Close this role" (unless more hires are planned) and show what carries forward. Block it if the person is already a staff member. | S–M | Hire → Add employee, close-the-opening checkbox, duplicate guard [18] | The minors background-check gate stays first. This is the seam to onboarding (section B). |
| QW-8 | **Role summary beside the apply form** on a laptop. | S | Already noted in the UX review §12.4 | Already queued as a follow-up. |

**Looked at and not recommended now:**

- **Job boards, source-tracked links and the funnel report.** At 2 or 3 hires a year the numbers are too small to learn from.
- **A mobile app.** The Epic 7 phone-first work covers it.
- **Talent pools.** Our applicant record already matches people across roles by email.
- **Bulk status changes.** Volume is too low.
- **Interview self-scheduling.** PRD "Later".
- **Automatic disqualifying questions.** This conflicts with the PRD "Never automated screening".

### B. A possible next initiative: welcome and onboarding

**Why this one.** It is the module next to ours, and BambooHR treats it as the natural continuation of hiring [18][42]. It is small for a church: one or two new staff a year, and a checklist the hiring manager probably keeps on paper today. Our PRD already lists onboarding as "Later: after the first hire made with the tool".

**Scope sketch (v1):**

1. **Start onboarding from Hired.**
   - The button appears only after the hire is recorded and, for roles that work with minors, the background check is Cleared.
   - It creates a **Staff member** record from the application: name, emails, phone, role title, start date, and a link back to the application.
2. **Welcome page for the new hire.** A private link, built the same way as our applicant page (INV-8 pattern), showing:
   - arrival time, place and contact person;
   - what to bring;
   - a short first-day schedule;
   - a few forms: emergency contact, address, photo;
   - documents to read and acknowledge, such as the staff handbook and child-safety policy.

   No account is needed, and the link stops working after the first week.
3. **Staff checklist.**
   - Each template is a set of tasks. Every task has an assignee type (hiring manager, admin, office, the new hire) and a due date counted from the start date, such as −7 days or +30 days.
   - Some tasks apply only to some roles: works with minors, ministerial.
   - Starting onboarding copies the template onto the person. Due tasks appear in the Needs-you view.
4. **Reminders** to the new hire before the start, for anything unfinished, and to assignees for overdue tasks.
5. **Offboarding** reuses the same structure, counted from the last day. This could be v2.

**Data model sketch (new tables):**

| Table | Key fields | Notes |
|---|---|---|
| `staff_member` | id, application_id (nullable), name, emails, phone, role_title, start_date, end_date, status (Pre-start, Active, Left) | Created at Hired. BambooHR's fixed Active/Inactive switch [56] is the model. Keep it this small until employee records are a real initiative. |
| `checklist_template` | id, name, kind (onboarding, offboarding) | Several templates allowed, for example ministry staff and office staff. |
| `checklist_template_task` | template_id, title, description, assignee_type, due_offset_days, applies_if (minors, ministerial), needs_acknowledgment, attachment_file_id | Due dates are counted from the start or end date, as BambooHR does [48]. |
| `checklist_task` | staff_member_id, copied_from_task_id, title, assignee_user_id or "new hire", due_date, status (Open, Done, Skipped), done_by, done_at | A per-person copy that can be edited without touching the template [49]. |
| `welcome_page` | staff_member_id, token, arrival_at, place, contact_user_id, what_to_bring, schedule (list), expires_at | Same link mechanics as the applicant page. |
| `staff_document` | staff_member_id, file_id, source (application, acknowledgment, upload), acknowledged_at | Files sorted by where they came from, as BambooHR does [52]. |

**The handoff from Hired, and one retention conflict to settle first:**

- **The conflict.** Our retention rule (INV-6, E06) purges an application 1 year after the role is Filled. For a hire, some of that record must outlive the purge: proof that the background check was Cleared, the start date, and probably the vote outcome.
- **The proposal.** At "Start onboarding", copy the few facts the staff file needs into `staff_member` and `staff_document`, and let the application purge on its normal clock.
- **Who must confirm it.** The church's employment lawyer, as part of OQ-4. Employee files have their own retention rules, separate from applicant records.
- **Size.** Roughly one epic of 6 to 8 stories, reusing sign-in, email templates, the applicant-link pattern, the access log and export.

### C. If the church wants employee records beyond onboarding

Borrow these structural ideas, not BambooHR's breadth:

1. **One person record with dated history tables**: job, status, pay if ever needed [6]. Never overwrite; add a dated row.
2. **Documents in folders filled by source**, plus company-wide files such as handbooks and policies [52].
3. **Private admin notes** that the staff member never sees [7].
4. **Roles plus per-object grants**:
   - Keep our three app roles.
   - Later, add "lead on this role" and "can see this staff member" grants, the way BambooHR grants a Hiring Lead or shares a report [3].
   - This also answers the PRD's "Later: per-role access".
5. **Time-off requests with one approver** are the most likely next ask from staff. They are a moderate build, and still manageable.

### D. What not to build, and why

| Module | Recommendation | Why |
|---|---|---|
| **Payroll and taxes** | Do not build. Keep the current payroll provider. | Tax tables, filings and year-end forms change every year and carry penalties. BambooHR itself spreads payroll across 9 sub-topics and partners [1]. The PRD says "never". |
| **Benefits administration** | Do not build. | Carrier feeds, enrollment windows and ACA reporting [1] are regulated and specialist. Churches often use a denominational plan anyway. |
| **Time and attendance** (clocks, kiosks, shift scheduling) | Do not build. | Hardware, wage-and-hour rules, and little use for salaried ministry staff. |
| **Performance reviews, 360 feedback and goals** | Not now. | BambooHR puts these in a higher tier [9]. A church may prefer a simple annual conversation held outside software. Revisit only if leadership asks. |
| **Compensation bands, benchmarking and total rewards** | Do not build. | Built for larger organizations. BambooHR keeps it in its top tier only [9]. |
| **Surveys, community feed and recognition** | Do not build. | The church already has communication channels. |
| **E-signature** | Do not build our own. | The legal and audit requirements are real [55]. If signing is needed, link to a signing service or accept a typed acknowledgment for policies. |
| **Job boards, EEO reports and AI features** | Do not build. | Volume is too low, and EEO reporting duties depend on headcount and religious-employer status (a lawyer question). AI ranking is a PRD "never". |

---

## Conflicts with decisions already made

1. **"Never: a full HR system" versus "in-house alternative".**
   - The PRD's non-goals say never payroll, benefits or a full HR system.
   - Its "What this is" section says the tool should grow into full HR management as a program of initiatives (OQ-8).
   - The request behind this research ("in house alternative") leans toward the second.
   - Recommendation: replace "full HR system" with an explicit list. Onboarding and basic staff records: **in**. Payroll, benefits, time clocks: **never**. This is **decision 1**.
2. **Offer letters, interview scheduling and job boards are PRD "Later, if volume grows".** BambooHR treats all three as core [13][27][28][32]. Nothing here argues for moving them earlier. A simple offer letter generated from a template, without e-signature, is the only one cheap enough to consider (**decision 3**).
3. **Automatic emails on stage change versus a human in the loop.** BambooHR sends status-triggered emails automatically [13]. Our E05 sends every message by hand. QW-5 keeps it manual, with a suggestion. Turning on auto-send would change E05's design (**decision 4**).
4. **Replies.** E05 decision D2 sets Reply-To to the staff member's own address, so replies land in their inbox. BambooHR routes replies back into the candidate's profile [23]. Doing the same would reverse D2 and add an inbound-email service (**decision 5**).
5. **Ratings.** BambooHR sorts and filters by star rating [38]. Our PRD's "never" list and UX review §12.3 deliberately keep ratings out of ordering. This research does not reopen that.
6. **Automatic disqualifying questions** [13] conflict with "never automated screening". Not recommended.
7. **Reviewer access.** BambooHR gives reviewers accounts: collaborators, including non-employee users [20]. We chose a no-login private share link for the committee and consistory (E03, INV-2). Both are defensible. Ours is simpler for volunteers, theirs is easier to audit per person. No change recommended. Per-person access logging on the share link is the gap to watch.
8. **Retention versus an employee file** (section B). Applicant purge (INV-6) and a hired person's file pull in opposite directions. This needs an answer before onboarding stores anything.

---

## Decisions made (hiring manager, 2026-12-15, relayed by BMad HQ)

| # | Question | Decision | Where it went |
|---|---|---|---|
| 1 | Scope of "in-house alternative" | **Hiring plus onboarding only.** Never payroll, benefits, time clocks, performance reviews, compensation or e-signature. Basic staff records are out for now. **Replaced 2026-12-23:** a staff portal with modules; onboarding first, then communications requests, receipts, staff records and directory, time off. Payroll, taxes, benefits and time clocks stay with the current provider. | PRD Scope (In now / Later / Never) |
| 2 | When to start onboarding | **Plan it now**, so it is ready to build straight after Epic 7. | Epic 8, Welcome and onboarding |
| 3 | Offer letters | **Keep them in Word.** Upload the signed copy to the candidate's profile; the existing document upload already accepts PDF and Word. | PRD Scope; no story needed |
| 4 | Stage-change emails | **Suggest the template only. Never auto-send.** | Epic 9, Hiring polish |
| 5 | Candidate replies | **Keep them going to the sender's inbox** (E05 D2 stands). This was the analyst's recommendation; the hiring manager was not asked. | No change |
| 6 | Retention of a hire's file | **On the lawyer's list (OQ-4).** Until then, the hire's record is exempt from the applicant purge. | PRD OQ-4, INV-6; Epic 8 story 2 |

The questions as they were put to the hiring manager follow, kept for the record.

## Decisions for the hiring manager

1. **Scope of "in-house alternative".** Hiring plus onboarding only? Hiring, onboarding and basic staff records? Or, later, time-off requests too? *Recommended: hiring and onboarding now, staff records when there is a second need; never payroll or benefits.*
2. **When to start onboarding.** Right after Epic 7, or after the first real hire through the tool, as the PRD says? *Recommended: plan it after Epic 7, build it when a hire is a month or two from starting, so it is tested on a real person.*
3. **Offer letters.** Keep writing them in Word, or generate them from a template in the app (no e-signature)?
4. **Stage-change emails.** Suggest only (QW-5), or send automatically with an undo window? *Recommended: suggest only.*
5. **Candidate replies.** Keep replies going to the sender's inbox (today), or capture them on the profile (bigger build)? *Recommended: keep as is.*

---

## Sources

All BambooHR pages were accessed 2026-12-15, signed out. Help articles carry no visible publication date, so the freshness of each is "current as of access". Confidence is high for what an article plainly states, and lower where noted in the text.

| # | Supports | Publisher | Page | Accessed |
|---|---|---|---|---|
| [1] | Module and topic catalogue | BambooHR | https://help.bamboohr.com/s/topiccatalog | 2026-12-15 |
| [2] | Count of public articles (594) | BambooHR | https://help.bamboohr.com/s/sitemap-topicarticle-1.xml | 2026-12-15 |
| [3] | Navigation menu, hiring access, per-object grants | BambooHR | https://help.bamboohr.com/s/article/2086908 | 2026-12-15 |
| [4] | Employee profile tabs | BambooHR | https://help.bamboohr.com/s/article/587295 | 2026-12-15 |
| [5] | Standard fields, tables and tabs | BambooHR | https://help.bamboohr.com/s/article/587329 | 2026-12-15 |
| [6] | Historical vs standard tables | BambooHR | https://help.bamboohr.com/s/article/587706 | 2026-12-15 |
| [7] | Employee notes and manager scope | BambooHR | https://help.bamboohr.com/s/article/587784 | 2026-12-15 |
| [8] | Employee access level view | BambooHR | https://help.bamboohr.com/s/article/587361 | 2026-12-15 |
| [9] | Packages and job-opening caps | BambooHR | https://help.bamboohr.com/s/article/1944066 | 2026-12-15 |
| [10] | Home widgets | BambooHR | https://help.bamboohr.com/s/article/587797 | 2026-12-15 |
| [11] | Approval entry points | BambooHR | https://help.bamboohr.com/s/article/788839 | 2026-12-15 |
| [12] | Job Organization settings | BambooHR | https://help.bamboohr.com/s/article/2119474 | 2026-12-15 |
| [13] | Job opening wizard, statuses, pipeline, automated emails, disqualifying questions | BambooHR | https://help.bamboohr.com/s/article/587638 | 2026-12-15 |
| [14] | Job opening candidate list | BambooHR | https://help.bamboohr.com/s/article/587643 | 2026-12-15 |
| [15] | Cross-job candidate list, identity by email | BambooHR | https://help.bamboohr.com/s/article/882011 | 2026-12-15 |
| [16] | Moving a candidate between jobs | BambooHR | https://help.bamboohr.com/s/article/588004 | 2026-12-15 |
| [17] | Changing a candidate's status | BambooHR | https://help.bamboohr.com/s/article/587651 | 2026-12-15 |
| [18] | Hire step, close-opening checkbox, duplicate guard | BambooHR | https://help.bamboohr.com/s/article/587653 | 2026-12-15 |
| [19] | Comments, comment prompt, history timeline, attachments at hire | BambooHR | https://help.bamboohr.com/s/article/587655 | 2026-12-15 |
| [20] | Collaborators and notification rules | BambooHR | https://help.bamboohr.com/s/article/587848 | 2026-12-15 |
| [21] | Hiring email notifications | BambooHR | https://help.bamboohr.com/s/article/587670 | 2026-12-15 |
| [22] | Sending, scheduling and delivery status of candidate emails | BambooHR | https://help.bamboohr.com/s/article/588071 | 2026-12-15 |
| [23] | Reply threading back into the profile | BambooHR | https://help.bamboohr.com/s/article/588067 | 2026-12-15 |
| [24] | Email templates and placeholders | BambooHR | https://help.bamboohr.com/s/article/588068 | 2026-12-15 |
| [25] | Built-in email templates | BambooHR | https://help.bamboohr.com/s/article/588069 | 2026-12-15 |
| [26] | Offer letter templates | BambooHR | https://help.bamboohr.com/s/article/759942 | 2026-12-15 |
| [27] | Sending and tracking an offer | BambooHR | https://help.bamboohr.com/s/article/760075 | 2026-12-15 |
| [28] | Interview self-scheduling | BambooHR | https://help.bamboohr.com/s/article/1976009 | 2026-12-15 |
| [29] | Background checks through a partner | BambooHR | https://help.bamboohr.com/s/article/2068040 | 2026-12-15 |
| [30] | Source-tagged share links | BambooHR | https://help.bamboohr.com/s/article/587657 | 2026-12-15 |
| [31] | Careers website | BambooHR | https://help.bamboohr.com/s/article/587668 | 2026-12-15 |
| [32] | Job Boards tab | BambooHR | https://help.bamboohr.com/s/article/2099129 | 2026-12-15 |
| [33] | Candidate Sources report | BambooHR | https://help.bamboohr.com/s/article/587875 | 2026-12-15 |
| [34] | Candidate Funnel report | BambooHR | https://help.bamboohr.com/s/article/1127811 | 2026-12-15 |
| [35] | EEO reports (race and gender) | BambooHR | https://help.bamboohr.com/s/article/587876 | 2026-12-15 |
| [36] | Talent pools | BambooHR | https://help.bamboohr.com/s/article/1433198 | 2026-12-15 |
| [37] | Bulk candidate updates | BambooHR | https://help.bamboohr.com/s/article/588063 | 2026-12-15 |
| [38] | Hiring mobile app: openings list, new-candidate marker, sorting | BambooHR | https://help.bamboohr.com/s/article/875056 | 2026-12-15 |
| [39] | Hiring mobile app: candidate info, who changed the status | BambooHR | https://help.bamboohr.com/s/article/875031 | 2026-12-15 |
| [40] | How a candidate applies | BambooHR | https://help.bamboohr.com/s/article/587666 | 2026-12-15 |
| [41] | Adding a new employee | BambooHR | https://help.bamboohr.com/s/article/587299 | 2026-12-15 |
| [42] | Creating and sending a New Hire Packet | BambooHR | https://help.bamboohr.com/s/article/588009 | 2026-12-15 |
| [43] | New Hire Packet template | BambooHR | https://help.bamboohr.com/s/article/1376515 | 2026-12-15 |
| [44] | The new hire's view of the packet | BambooHR | https://help.bamboohr.com/s/article/588010 | 2026-12-15 |
| [45] | Self-onboarding email notifications | BambooHR | https://help.bamboohr.com/s/article/588011 | 2026-12-15 |
| [46] | Data a new hire fills in | BambooHR | https://help.bamboohr.com/s/article/588014 | 2026-12-15 |
| [47] | New Hire Packet FAQ: temporary access | BambooHR | https://help.bamboohr.com/s/article/1492609 | 2026-12-15 |
| [48] | Onboarding and offboarding setup, task fields | BambooHR | https://help.bamboohr.com/s/article/587615 | 2026-12-15 |
| [49] | Customizing one person's task list | BambooHR | https://help.bamboohr.com/s/article/587617 | 2026-12-15 |
| [50] | Completing a task | BambooHR | https://help.bamboohr.com/s/article/587627 | 2026-12-15 |
| [51] | Onboarding and offboarding notifications | BambooHR | https://help.bamboohr.com/s/article/587629 | 2026-12-15 |
| [52] | Files vs documents | BambooHR | https://help.bamboohr.com/s/article/587287 | 2026-12-15 |
| [53] | E-signatures | BambooHR | https://help.bamboohr.com/s/article/557531 | 2026-12-15 |
| [54] | Signed documents report | BambooHR | https://help.bamboohr.com/s/article/557539 | 2026-12-15 |
| [55] | E-signature law and audit trail | BambooHR | https://help.bamboohr.com/s/article/721525 | 2026-12-15 |
| [56] | Active vs inactive status | BambooHR | https://help.bamboohr.com/s/article/587297 | 2026-12-15 |
| [57] | Overview of the onboarding process | BambooHR | https://help.bamboohr.com/s/article/960688 | 2026-12-15 |

## Staleness map

| Claim class | Re-check by | How |
|---|---|---|
| Feature details (wizard steps, limits such as 15 steps, 20 emails, 9 questions, 10 schedule items) | 2027-03 | Refresh: re-read sources 13, 42 and 43 |
| Packages and job-opening caps | 2027-03 | Re-read source 9 and the public pricing page |
| Module catalogue | 2027-06 | Re-run the catalogue crawl (the sitemap lists new articles weekly) |
| Our-side facts (PRD, epics) | Whenever the PRD changes | Re-check the comparison table |
