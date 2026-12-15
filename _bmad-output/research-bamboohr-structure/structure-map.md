# BambooHR structure map

Part of [research-bamboohr-structure.md](research-bamboohr-structure.md). The bracketed numbers point to that report's Sources table.

**What this covers.** BambooHR as its public help centre presents it, accessed signed out on 2026-12-15. The full topic tree, with public article titles under every topic, is in [digests/catalogue-r1-1.md](digests/catalogue-r1-1.md). The detailed, cited reading notes are in [digests/](digests/).

## 1. Modules

The help centre groups everything into 24 top-level topics [1]. Grouped by what they do:

| Group | Modules (public article count, signed out) | Relevance to us |
|---|---|---|
| **People data** | Employee profile and HR admin settings (59); Documents and E-Signatures (11); Compensation and Job Structure (16) | Staff records: a possible later initiative |
| **Hiring and starting** | Hiring, Onboarding and Offboarding (62, including 27 on job openings and candidates and 14 on onboarding) | **Closest to us** |
| **Time** | Time Off (40); Time & Attendance: timesheets, clocks, kiosk, shift scheduling (32) | Time off: maybe later. Clocks: no |
| **Pay** | Payroll (15 public; most are behind sign-in); Benefits Administration (13); Employee Benefits tracking | No |
| **Growth** | Performance Management: assessments, feedback, goals, 1:1s (28) | Not now |
| **Culture** | Employee Experience: eNPS, wellbeing, community, recognition (40) | No |
| **Insight** | Reporting: standard reports, dashboards, hiring reports (39) | Small: we have export |
| **Control** | Access Levels (1 public); Approvals and Workflows (1 public) | The model matters; the detail is behind sign-in |
| **Ecosystem** | Partner Integrations (155), Embedded Partners (13), Marketplace, AI (11) | No |
| **Audience guides** | For Employees (51), For Managers (20), Mobile App (18), Getting Started (39), FAQs (30), Videos (45) | Useful for navigation and roles |

Total: 199 topics and about 592 unique public articles, against 594 in the sitemap [1][2].

## 2. Core objects and how they relate

```mermaid
erDiagram
  JOB_OPENING ||--o{ APPLICATION : "receives (one profile per job)"
  CANDIDATE ||--o{ APPLICATION : "same email = same candidate"
  JOB_OPENING }o--|| USER : "hiring lead"
  JOB_OPENING }o--o{ USER : "collaborators"
  JOB_OPENING }o--o{ CANDIDATE_STATUS : "pipeline picks up to 15"
  APPLICATION }o--|| CANDIDATE_STATUS : "current status"
  APPLICATION ||--o{ COMMENT : "threaded, internal"
  APPLICATION ||--o{ HISTORY_EVENT : "status, rating, offer, hire, move"
  APPLICATION ||--o{ EMAIL : "sent, scheduled, replies"
  APPLICATION ||--o| OFFER : "template, e-sign, Offer Signed"
  APPLICATION ||--o{ INTERVIEW : "self-scheduled"
  APPLICATION ||--o| EMPLOYEE : "Hire -> Add employee"
  EMPLOYEE ||--o{ HISTORY_ROW : "job, status, pay (dated rows)"
  EMPLOYEE ||--o{ DOCUMENT : "folders by source"
  EMPLOYEE ||--o| NEW_HIRE_PACKET : "welcome, forms, tasks"
  EMPLOYEE ||--o{ TASK : "onboarding / offboarding copy"
  TASK_TEMPLATE ||--o{ TASK : "copied at activation"
  EMPLOYEE }o--|| ACCESS_LEVEL : "what they can see/do"
```

**Key facts behind the diagram:**

- **Candidates and applications.** A candidate is identified by email address. Each job keeps its own profile, and a move between jobs freezes the old profile read-only [15][16].
- **Statuses.** They come from one company-wide list, and each job picks a subset. New and Hired are fixed; Offer and Offer Signed appear when an offer is sent and when it is signed. Statuses are grouped as active or "not hired because…" [13][27][34].
- **Hire creates the employee.** The application pre-fills the employee record, comment attachments move to the employee's documents, and the step can close the opening [18][19].
- **Employee data.** Data lives in tabs made of fields and tables. Job, employment status and compensation are *historical* tables: dated rows, never overwritten [4][5][6].
- **Onboarding is template then copy.** Activation copies the task template onto the person, and that copy is edited independently. Due dates count from the hire date, and offboarding counts from the termination date [48][49].
- **Documents and files.** Per-employee *documents* are filled automatically by source. Company *files* are shared by grant [52].

## 3. Permission model

| Layer | What it is | Example |
|---|---|---|
| **Access level** | A named role that grants tabs and fields as view or edit; manager levels are scoped to direct or indirect reports [3][7] | Account Owner, Full Admin, Payroll Admin, Manager, Employee, Custom; non-employee users |
| **Per-object grant** | Rights on one thing, independent of level [3] | Hiring Lead or collaborator on one job; schedule manager; a shared report or file |
| **Hiring defaults** | A shared job shows resumes only unless the sharer allows more. A Hiring Lead sees and edits everything for their own jobs only. Anyone who can see a candidate can email them [3][22] | — |
| **Temporary access** | A new hire completes the welcome packet without an account; login starts on the hire date [47] | — |

The access-level builder itself is behind sign-in, so the exact permission list was not read.

**Mapped onto us:**

| BambooHR | Our dashboard |
|---|---|
| Full Admin | admin |
| Hiring Lead | hiring manager, but scoped to everything today; per-role scoping is PRD "Later" |
| Collaborator | interviewer, plus the committee's no-login share link |
| Temporary new-hire access | our applicant link (INV-8) |

## 4. Navigation

- **Left sidebar.** Home, My Info, People, Files and My Account for everyone. Reports for managers. Settings and Help for admins. Hiring, Payroll, Compensation, Benefits and Time & Attendance appear only when granted [3].
- **Home.** Widgets in three groups: personal (time off, goals, What's Happening, a new-hire welcome card), company (celebrations, who's out, links) and admin (my team, insights) [10].
- **Hiring tab.** Job Openings, Candidates and Talent Pools; New Job Opening, careers site and embed code at the top right [13][31][36].
- **Job opening page.** Pipeline strip with counts (click to filter), candidate table with inline rating and status, collaborators, share, reports, export, scheduled emails, Job Boards tab [14][22][32].
- **Candidate profile.** Status menu (with "create offer" beneath it), quick comment and quick email, tabs for Notes, Emails, Interviews and Offer, and a sidebar linking moved or archived profiles [16][19][27][28].
- **Settings > Hiring.** Candidate statuses, email, offer and interview templates, calendar access, candidate sources [13][24][26][28][30].
- **Settings > Job Organization.** Job profiles, locations, departments, divisions, teams, EEO categories, skills [12].
- **Approvals.** These reach the approver by email, inbox, mobile, calendar or the home feed [11].

## 5. Key workflows

1. **Open a role:**
   - The wizard covers job info, application questions (with optional knock-out questions), pipeline and automatic emails.
   - The job is published only while Open [13].
2. **Apply:**
   - The candidate submits the form and gets an automatic confirmation.
   - The Hiring Lead and the job's creator are emailed. Knocked-out applicants trigger no alert [40][21].
3. **Review:**
   - Pipeline counts and a candidate table, with inline rating and status changes.
   - A comment prompt follows each change, and collaborators are emailed only when there is a comment [14][19][20].
4. **Communicate:**
   - Send a template now or in a slot, or let a status rule send it.
   - Delivery is tracked, and replies thread back into the profile [13][22][23].
5. **Interview:** a self-scheduling link books time on the organizer's calendar [28].
6. **Offer:**
   - A template, job and pay details, then preview and send.
   - The candidate views and e-signs, and the status becomes Offer Signed [26][27].
7. **Hire:**
   - Status Hire opens Add New Employee, pre-filled, with "close this opening".
   - From there, optionally send the New Hire Packet [18][41].
8. **Pre-start:**
   - The packet holds a welcome, when and where, forms, get-to-know-you questions, the new hire's tasks and a first-day schedule.
   - Reminders go out at 2 weeks, 1 week and 3 days before the start [42][43][45].
9. **Onboard:**
   - The checklist is copied from the template, and assignees are emailed.
   - Tasks are worked from email or the inbox. Colleagues get a welcome email on day one [48][50][51][45].
10. **Offboard:** the same checklist mechanism, counted from the termination date [48].
