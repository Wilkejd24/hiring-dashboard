---
title: "Hiring dashboard"
template: prd
status: final
created: "2026-12-13"
updated: "2026-12-23 (staff portal: new scope, E19)"
sources:
  - ../../research-applicant-tracking-system-features/research-applicant-tracking-system-features.md
  - ../../../docs/brand/DESIGN.md
  - ../../research-bamboohr-structure/research-bamboohr-structure.md
---

# Hiring dashboard

## Table of Contents

- [Problem and users](#problem-and-users)
- [OKRs](#okrs)
- [Scope and non-goals](#scope-and-non-goals)
- [Invariants](#invariants)
- [Shared nouns and seams](#shared-nouns-and-seams)
- [Journeys](#journeys)
- [Capabilities Matrix](#capabilities-matrix)
- [Epic map](#epic-map)
- [Deferred decisions and risks](#deferred-decisions-and-risks)

## Problem and users

**Readers and inputs.** This document is for the hiring manager, Chad, the builders and the coding agents. It builds on the [applicant tracking research](../../research-applicant-tracking-system-features/research-applicant-tracking-system-features.md) and the [CCC design system](../../../docs/brand/DESIGN.md).

**Who it serves.**

- **Hiring manager (the user):** runs most of the hiring at Christ Community Church.
- **Chad:** the most frequent co-interviewer. He needs access to applicants.
- **Personnel committee:** receives resumes, interview notes and other applicant information, interviews candidates and votes.
- **Consistory:** votes to hire. The consistory uses the same private link as the personnel committee.
- **Applicants:** the people applying for church roles.

**The problem today.** The hiring manager emails documents and PDFs to the personnel committee for each candidate. A shared link would replace that. [ASSUMPTION: notes, questionnaires, videos, assessments and status live in separate files and inboxes, so no single place shows where a hire stands.]

**What this is.** HR software for the church, starting with hiring. It is a standalone web application. On 2026-12-23 the hiring manager widened it: the app grows into the church's **staff portal**, with modules, and people see only the modules they have access to. This replaces the 2026-12-15 edge of hiring plus onboarding only (see [Scope and non-goals](#scope-and-non-goals)). This hiring initiative is the first; onboarding follows as Epic 8. Candidates apply and complete steps in it. The hiring manager runs each hire in it. Reviewers open candidates through a private link.

**Who sees applicant information.** Everyone in the hiring process can see applicant information: the hiring manager, Chad, the personnel committee and the consistory. The church trusts these teams. The risk is a forwarded link: outsiders would then see the church's decision making and the questions it has about people.

**What candidates are owed.** Clarity about the application and interview process and about how the decision is made. Every candidate is treated well.

**The decision.** The personnel committee votes, and then the consistory votes to hire.

**Volume.** The church makes 2 to 3 hires a year at most.

**Roles differ.** Some roles are ministerial, and some work with minors. This depends on the role. *(2026-12-22: the hiring manager removed the ministerial flag.)*

## OKRs

[ASSUMPTION: every key result below is John's proposal. The user has not reacted to any band yet.]

**Objective 1: every applicant hears back from the church.**

| ID | Measure | Today | Passable | Good | Excellent | How measured, when read | Epics |
|---|---|---|---|---|---|---|---|
| **OKR-1 — Acknowledged** | Share of applicants who get an acknowledgment within 1 business day of applying | Unknown | 90% | 100% | 100%, within 1 hour | Email log in the tool, read at each hire's close | E04, E05 |
| **OKR-2 — Closed loop** | Share of applicants who get a decision message within 5 business days of the hire decision | Unknown | 90% | 100% | 100%, within 2 business days | Email log in the tool, read at each hire's close | E05 |

**Objective 2: the committee decides from one place, not email attachments.**

| ID | Measure | Today | Passable | Good | Excellent | How measured, when read | Epics |
|---|---|---|---|---|---|---|---|
| **OKR-3 — No attachments** | Applicant documents emailed as attachments during a hire | All of them | 3 or fewer | 0 | 0 | Hiring manager's count at each hire's close | E02, E03, E04 |

**Objective 3: every new hire starts ready (added 2026-12-15 with E08).**

| ID | Measure | Today | Passable | Good | Excellent | How measured, when read | Epics |
|---|---|---|---|---|---|---|---|
| **OKR-4 — Ready on day one** | Share of a new hire's checklist tasks due on or before the start date that are done or skipped by the start date | Unknown (paper) | 80% | 100% | 100%, and the new hire finished their welcome tasks 3 days early | Onboarding checklist in the tool, read on each hire's start date | E08 |

[ASSUMPTION: John's proposal; the hiring manager has not reacted to these bands.]

**Counter-metrics.**

- **Application length** keeps OKR-1 and OKR-2 honest: a typical applicant finishes the form in 15 minutes or less.
- **Admin time** keeps OKR-3 honest: the hiring manager's own estimate of hours spent on hiring admin, compared with the previous hire.

## Scope and non-goals

**In now**

- Sign-in by emailed link to the person's church email address, with permissions by role for the people who run hiring. Google sign-in comes later; all staff who might sign in have a church Google account. [ASSUMPTION: the first roles are admin, hiring manager and interviewer; Chad is an interviewer.]
- A private share link, always available, so the personnel committee and the consistory can review candidates without signing in.
- Steps customizable to each position. For each role, the hiring manager chooses which steps it uses, their order and their content:
  - A longer questionnaire sent to candidates as an initial step.
  - A request for a recorded intro video.
  - Assessments, with a place to record each assessment and its results.
- Assessment fields in the application form, for assessments the candidate has already completed. The major ones are Enneagram, DISC, Working Genius and StrengthsFinder (CliftonStrengths). Each role chooses which ones to ask about. [ASSUMPTION: each assessment gets structured result fields plus an optional result-file upload, and the hiring manager can add other assessments.]

- Roles with ministerial and works-with-minors flags. *(2026-12-22: works-with-minors only; the ministerial flag was removed.)*
- Candidate profiles with documents, notes from the hiring manager and Chad, and stages.
- The candidate writeup, committee feedback and both votes.
- A public application form with an automatic acknowledgment.
- Messages to candidates at each step and at the decision.
- Retention, export and the role safeguards.
- The intro video arrives as a link the applicant sends (for example YouTube, Vimeo, Loom or Google Drive). The applicant does not upload a video file.
- An assessment is recorded as structured results, an uploaded result file, notes, or any mix of these.

**Staff portal (hiring manager, 2026-12-23)**

"I imagine the app becoming a full on dashboard where you can jump between modules depending on what you have access to." Approved build order:

1. **Portal home (E19):** access levels, Google sign-in, quick links, resources, and a Receipts tile that links to the existing receipt app.
2. **Onboarding** as the first module to make great, from the approved mockups (`ux-portal-2026-12/`).
3. **Receipts and mileage** moved in as a module.
4. **Communications requests** (placed here by the hiring manager, 2026-12-23): our own request system in place of today's monday.com form.
5. ~~Staff directory~~ (dropped 2026-12-26: a small staff has no need of it). ~~Staff records~~ (set aside the same day). **Time off**: a real problem (hiring manager, 2026-12-26: "right now staff just send an email, but there is no real tracking and it's not always clear to solmeone who is off when and if htere is overlap"). Later: documents and reminders, yearly check-ins, offboarding.

Payroll, taxes, benefits and time clocks stay with the current provider. Permanent staff files wait for the lawyer's answer (OQ-4).

**Later**

- More roles and finer permissions. These come in as the software grows into full HR management.
- Per-role access: choosing which interviewers see which role.
- Basic staff records (a person file kept after onboarding: job history, documents, notes). Out on 2026-12-15; back in on 2026-12-23 as step 5 of the staff portal.

**Planned next (hiring manager, 2026-12-16)**

- **Website and job boards (E13):** "how we connect this both to our website but also posting to job boards." The church site runs on The Church Co; the boards that matter are Indeed, church job boards, LinkedIn and Google for Jobs. Built after E12.
- **Interview scheduling (E14):** "helpful tools for the interview process such as the ability to schedule interviews." Replanned the same day: *"something more like calendly that could look at my schedule and help suggest free opportunities to meet."* The church is on Google Workspace; the app reads only the hiring manager's calendar; staff interviewers only. Built after E13.
- Not built (John, 2026-12-16, from research): XML job feeds, automatic posting to boards, reading other interviewers' calendars. Reasons and revisit triggers are in each epic.

**Offer letters (decided 2026-12-15).** Offer letters stay in Word. The signed copy is uploaded to the candidate's profile with the existing document upload. The app does not generate, send or sign them.

**Planned now (decided 2026-12-15)**

- **Onboarding (E08):** a Hired step with a start date, a welcome page for the new hire, and a checklist copied from a template per new hire, with due dates counted from the start date and reminders. Built straight after Epic 7.
- **Hiring polish (E09):** small borrowings from commercial tools: a not-yet-opened marker, who moved a candidate and when, an optional note on a move, an undo window and delivery detail on messages, and a suggested (never automatic) template after a stage change.

**Never**

- Scoring candidates against criteria or interview scorecards. A general rating that records the team's judgment is allowed.
- Automated screening or AI ranking of candidates, including questions that reject applicants automatically.
- Messages sent automatically because a candidate changed stage. The app may suggest a template; a person always sends.
- These HR modules (hiring manager, 2026-12-15; reasons in the [BambooHR structure research](../../research-bamboohr-structure/research-bamboohr-structure.md#d-what-not-to-build-and-why)):
  - payroll and payroll taxes
  - benefits administration
  - time clocks and time and attendance
  - performance reviews, goals and 360 feedback
  - compensation bands and benchmarking
  - e-signature built into the app

## Invariants

[ASSUMPTION: John drafted these rules from the user's words. The user has not confirmed them yet.]

- **INV-1 — Shared by choice:** The hiring dashboard shall show applicant information only to signed-in users with permission and to holders of a valid share link.
- **INV-2 — Dead links stay dead:** IF a share link is revoked or expired, THEN the hiring dashboard shall refuse access behind that link.
  A share link stops when revoked or when its role is Filled or Closed; there is no time-based expiry (hiring manager, 2026-12-15).
- **INV-3 — Hidden from outsiders:** The hiring dashboard shall block search engines from indexing every applicant page, every staff page and every shared page. The public careers list (`/jobs`) and the page of each open, listed job are the only pages search engines may index (hiring manager, 2026-12-16: "we want our jobs to show up everywhere").
- **INV-4 — Process is clear (changed 2026-12-16):** Hiring steps are not shown to candidates anywhere (hiring manager, 2026-12-16). Candidates see only what they are asked to do, as plain to-dos on their application page; staff stage and step setup is unchanged.
- **INV-5 — Nobody left hanging:** IF an open application gets no message for 14 days, THEN the hiring dashboard shall flag the applicant to the hiring manager.
- **INV-6 — Kept one year:** The hiring dashboard shall keep each applicant's records for at least 1 year after the hiring decision for the role.
  A Hired application is exempt from the applicant purge until the church's employment lawyer answers OQ-4 (hiring manager, 2026-12-15); legal holds work as before.
- **INV-7 — Church owns the data:** The hiring dashboard shall let the hiring manager export every applicant record, with documents, at any time.
- **INV-8 — Applicant sees own only:** The hiring dashboard shall show an applicant only that applicant's own application and candidate steps.
- **INV-9 — Every access recorded:** The hiring dashboard shall record who viewed or changed each applicant record, and when. [ASSUMPTION: enterprise-level standard]
- **INV-10 — Data protected:** The hiring dashboard shall encrypt applicant data in transit and at rest. [ASSUMPTION: enterprise-level standard]
- **INV-11 — Recoverable:** The hiring dashboard shall keep daily backups that the church can restore. [ASSUMPTION: enterprise-level standard]

## Shared nouns and seams

[ASSUMPTION: John drafted this table. The user has not confirmed it.]

| Noun | What it is | Major states | Record held by |
|---|---|---|---|
| **Role** | A job the church is hiring for, with flags for ministerial and works-with-minors | Draft, Open, On Hold, Filled, Closed | Hiring dashboard |
| **Applicant** | One person, matched by email across roles | Active, Archived, Purged | Hiring dashboard |
| **Application** | One applicant applying for one role | Stage (see below); outcome Hired, Declined, Withdrew | Hiring dashboard |
| **Document** | A resume or other file attached to an application | Stored, Purged | Hiring dashboard |
| **Note** | An interviewer's notes on an application (hiring manager or Chad) | Draft, Saved | Hiring dashboard |
| **Candidate writeup** | The hiring manager's view of the candidate in four sections (summary, what we like, concerns, questions), drafted with AI if wanted | Saved | Hiring dashboard |
| **Committee feedback** | The committee's feedback on a candidate, recorded on the profile by staff (date, source, text) | Saved | Hiring dashboard |
| **Vote** | A committee or consistory decision on a candidate | Recommended, Declined; Approved, Declined | Hiring dashboard |
| **Share link** | A private, read-only link that opens the candidates the hiring manager picked, for reviewers | Active, Revoked | Hiring dashboard |
| **Candidate step** | A customizable item the church asks of a candidate: questionnaire, intro video or assessment [ASSUMPTION: one shared noun covers all three] | Not sent, Sent, Completed, Recorded | Hiring dashboard |
| **Message** | An email from the church to an applicant | Queued, Sent, Failed | Hiring dashboard and the email service |

The default stages are below. Each role can add, remove, rename or reorder stages.

```mermaid
stateDiagram-v2
  [*] --> Applied
  Applied --> Interview: hiring manager and Chad
  Interview --> CommitteeReview: writeup shared
  CommitteeReview --> CommitteeInterview
  CommitteeInterview --> CommitteeVote
  CommitteeVote --> ConsistoryVote: recommended
  ConsistoryVote --> Hired: approved
  Applied --> Declined
  Interview --> Declined
  CommitteeVote --> Declined
  ConsistoryVote --> Declined
  Applied --> Withdrew
  Interview --> Withdrew
```

**Seams**

| System outside this work | What crosses | Owner of the other side |
|---|---|---|
| Church website | A link to open roles and the application form | [ASSUMPTION: church communications staff] |
| Video hosts (YouTube, Vimeo, Loom, Google Drive) | The candidate's intro video link | The candidate |
| Assessment providers | Results the candidate or the hiring manager uploads | [ASSUMPTION: the provider; no integration in this initiative] |
| Email service | Messages to applicants (share links are copied by the hiring manager, not emailed) | Resend |
| Anthropic API | Applicant text sent to draft the candidate writeup (E03) | Anthropic |
| Applicant's inbox | Acknowledgment, updates, decision | The applicant |

## Journeys

**UJ-1 — From interview to committee** (draft, from the user's telling)

1. The hiring manager and Chad interview a candidate. Each of them keeps notes.
2. They write up the candidate together: what they think of the candidate, and which areas the committee should ask about.
3. The hiring manager shares the writeup with the personnel committee. Today this goes by email with PDFs; in the new tool it goes by private link.
4. The personnel committee interviews the candidate, often with the hiring manager and Chad.
5. The committee gives feedback. The tool saves the feedback with the candidate's profile.
6. The committee votes.
7. The consistory votes to hire the person.

```mermaid
flowchart LR
  A[Applicant applies] --> B[Hiring manager and Chad interview, keep notes]
  B --> C[Candidate writeup: view and questions for committee]
  C -->|private link| D[Personnel committee reviews]
  D --> E[Committee interview, often joint]
  E --> F[Committee feedback saved]
  F --> G{Committee vote}
  G -->|recommend| H{Consistory vote}
  H -->|hire| I[Hired]
  G -->|decline| J[Candidate told the outcome]
  H -->|decline| J
```

## Capabilities Matrix

| ID | Capability | Owning Epics | OKRs Moved |
|---|---|---|---|
| **CAP-1 — Role setup** | Create roles with flags; choose each role's hiring stages and candidate steps, their order and their content | E02, E04 | OKR-3 |
| **CAP-2 — Candidate record** | Profile, documents, notes, rating, stages, decline with reason, history, import of hires from earlier tools, search | E02 | OKR-3 |
| **CAP-3 — Committee review** | Candidate writeup, private share link, committee feedback | E03 | OKR-3 |
| **CAP-4 — Decision record** | Committee vote and consistory vote with dates and outcomes | E03 | OKR-3 |
| **CAP-5 — Application intake** | Public form with completed-assessment fields, process steps shown, automatic acknowledgment, duplicate matching | E04 | OKR-1 |
| **CAP-6 — Candidate steps** | Customizable questionnaire, intro video link, assessments and their results | E04 | OKR-3 |
| **CAP-7 — Candidate messages** | Editable templates, update and decision messages, no-contact flag | E05 | OKR-1, OKR-2 |
| **CAP-8 — Records and export** | Retention, purge, legal hold, full export | E06 | — |
| **CAP-9 — Role safeguards** | Works-with-minors roles get a background-check onboarding task; no hire gate (hiring manager, 2026-12-22, replacing the gate; ministerial duties record dropped 2026-12-15) | E06, E08 | — |
| **CAP-10 — Accounts and permissions** | Sign-in by emailed link (Google later), user accounts and permissions by role | E01 | OKR-3 |
| **CAP-11 — Onboarding** | Hired step with a start date; checklist templates copied per new hire with due dates from the start date; a welcome page for the new hire; reminders | E08 | OKR-4 |
| **CAP-12 — Hiring polish** | Not-yet-opened marker, who moved a candidate, optional note on a move, undo window and delivery detail on messages, suggested template after a stage change | E09 | OKR-1, OKR-2 |
| **CAP-13 — Job distribution** | Website link and embed for The Church Co, apply-by date and pay on listings (Google's validThrough and baseSalary), copy-and-post kit for job boards with a posted-on checklist and take-down reminders, applicant source | E13 | — |
| **CAP-14 — Interview scheduling** | Connect the hiring manager's Google Calendar; suggested open times from free/busy; events with Meet links and Google invites (.ics email fallback); candidate picks from offered times; reschedule and cancel; interviews in Needs you and on the applicant page | E14 | OKR-1 |
| **CAP-15 — Staff portal home** | A staff access level with nothing of hiring, module tiles by access, one list of what needs you, quick links and resources, Google sign-in for existing accounts | E19 | — |

## Epic map

### E01: Accounts and permissions

- Owns CAP-10.
- People who run hiring sign in with a link emailed to their church address, and each has a role that decides what they can see and do.
- Done when the hiring manager and Chad sign in with different permissions, and every access is recorded.
- Moves OKR-3. Needs nothing from another epic. Built as a shared base for later HR initiatives.
- Saved for this epic: "you do need sign in permissions for a lot of things as the tool grows into actual full HR management."

### E02: Candidate profiles and notes

- Owns CAP-1 (roles and their stages) and CAP-2.
- The hiring manager creates a role, adds candidates by hand, and keeps documents, notes from the hiring manager and Chad, and stages in one profile.
- Done when a whole hire can be tracked in the tool without a spreadsheet.
- Moves OKR-3. Needs E01.
- Saved for this epic: "Chad and I keep notes."

### E03: Committee review and decisions

- Owns CAP-3 and CAP-4.
- The hiring manager writes the candidate writeup and shares the role's candidates by private link. The committee leaves feedback, and the tool records the committee vote and the consistory vote.
- Done when the committee reviews a candidate with zero email attachments.
- Moves OKR-3. Needs the candidate profile from E02.
- Saved for this epic: "I think we need to pick which candidates to share through the link."
- Saved for this epic: "I think it should always be an option to do the link so we can share with the committee without them logging in."
- Saved for this epic: "we put together a writeup on the candidate and tell the committee what we think of them and what areas we need them to ask questions about"; "the committee's feedback should be saved with the candidate profile"; "They interview the candidate, often with us. Then they vote. This then goes to the consistory who votes to hire the person."

### E04: Application and candidate steps

- Owns CAP-5, CAP-6 and the per-role step setup in CAP-1.
- Candidates apply through a public form and complete the steps each role uses: questionnaire, intro video link and assessments.
- Done when a candidate applies and completes all steps with no email back and forth.
- Moves OKR-1 and OKR-3. Needs E02.
- Saved for this epic: "In the application form we will likely ask candidates about assessments they've completed, so there should be spaces to record that. The major ones we use are Enneagram, DISC, Working Genius, and StrengthsFinder."
- Saved for this epic: "We often have a longer questionnaire we send to candidates as an initial step. We often ask for an intro video to be recorded and sent. These should all be customizable."; "We need space for assessments and a way to record them."

### E05: Candidate messages

- Owns CAP-7.
- The hiring manager sends updates and decisions from editable templates. The tool flags candidates with no contact for 14 days.
- Done when every candidate in a closed hire got a decision message.
- Moves OKR-1 and OKR-2. Needs E02. Uses E04 for the acknowledgment.
- Saved for this epic: "Candidates are owed clarity around the application/interview process, decision making, and just generally should be treated well."

### E06: Records and safeguards

- Owns CAP-8 and CAP-9.
- Retention and purge, legal hold, full export, and the works-with-minors checklist: each application's background-check status (Not started, Submitted, Cleared, Not cleared).
- Done when a role that works with minors cannot be marked hired until its background check is Cleared. *(Replaced 2026-12-22 by the hiring manager's decision: a background check never blocks a hire; it is an onboarding task.)*
- Dropped: 2026-12-15 the ministerial duties record, by the hiring manager; revisit with the church's employment lawyer if the ministerial exception matters.
- Moves no OKR directly; it carries INV-6 and INV-7. Needs E02.
- Retention (2026-12-15): the period is 1 year, a placeholder set by the hiring manager until the church's employment lawyer answers OQ-4; it is one setting in code. An application's clock starts when its role is marked Filled or Closed (closing a role decides every open application, so that is the role's hiring decision); an imported application's clock starts at its imported decision date. Reopening a Closed role clears the clock. A legal hold on a candidate or a role stops the purge.

### E07: UX overhaul

- Recorded in the [epic file](../tickets/epic-ux-overhaul/epic-ux-overhaul.md); it adds no capability.

### E08: Welcome and onboarding

- Owns CAP-11. Epic PRD: [prd-epic-welcome-and-onboarding](../tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md).
- Marking someone Hired asks for a start date and offers to close the role. The hiring manager starts onboarding from a checklist template, and the new hire gets a welcome page: when and where to arrive, who to ask for, what to bring, a short first-day schedule, and a few tasks of their own.
- Done when a hire's checklist runs from Hired to the start date in the tool, with reminders, and no paper list.
- Moves OKR-4. Needs E02, E04 (the applicant link), E05 (messages) and E06 (retention, minors gate). Builds after E07.
- Saved for this epic: "plan onboarding now, so it's ready to build straight after Epic 7" (hiring manager, 2026-12-15).

### E09: Hiring polish

- Owns CAP-12. Small borrowings from the [BambooHR structure research](../../research-bamboohr-structure/research-bamboohr-structure.md), recommendations 2 and 3.
- Done when a new candidate is marked until someone opens them, the profile says who moved a candidate and when, a decision message can be cancelled for a few minutes after Send, a bounced message shows as bounced, and a stage change suggests its template.
- Moves OKR-1 and OKR-2. Builds after E07, alongside E08.
- Saved for this epic: "suggest the template only, never auto-send" (hiring manager, 2026-12-15).

### E13: Website and job boards

- Owns CAP-13. Epic: [epic-website-and-job-boards](../tickets/epic-website-and-job-boards/epic-website-and-job-boards.md); research: [research-website-and-job-boards](../tickets/epic-website-and-job-boards/research-website-and-job-boards.md).
- The church website links to or embeds the open jobs; the hiring manager posts each job to boards from a copy-and-post kit and the app remembers where it is posted; every public application records its source.
- Done when a job posted to two boards shows each applicant's source, and the app reminds the hiring manager to take the posts down when the role closes.
- Builds after E12 (search engines, JobPosting, share).
- Saved for this epic: "how we connect this both to our website but also posting to job boards" (hiring manager, 2026-12-16).

### E14: Interview scheduling

- Owns CAP-14. Epic: [epic-interview-scheduling](../tickets/epic-interview-scheduling/epic-interview-scheduling.md); research: [research-interview-scheduling](../tickets/epic-interview-scheduling/research-interview-scheduling.md).
- The hiring manager connects their Google Calendar once; scheduling suggests open times from it, books the event with a Meet link and Google invites, or offers times the candidate picks from. Changes in either place stay in step; .ics email is the fallback.
- Done when an interview is set up with zero back-and-forth emails and lands in the candidate's and interviewers' Google Calendars.
- Builds after E13. Moves OKR-1 (an interview email counts as contact).
- Saved for this epic: "helpful tools for the interview process such as the ability to schedule interviews" (hiring manager, 2026-12-16).

### E19: Portal home

- Owns CAP-15. Epic: [epic-portal-home](../tickets/epic-portal-home/epic-portal-home.md).
- A plain staff access level that sees nothing of hiring comes first; then a home with module tiles and one "Needs you today" list, links and resources with a Receipts tile, and Google sign-in.
- Done when a staff member with no part in hiring signs in, finds the tools they need, and cannot reach a candidate, a role or any count of them.
- Saved for this epic: "a full staff portal with helpful links ot everything our staff need even connections to communications requests and shared reousrces" (hiring manager, 2026-12-23).

**First epic: E01, then E02 and E03.** The hiring manager confirmed this order. Sign-in is the base every later piece and initiative needs. E02 and E03 then remove the email attachments, which is the biggest pain today. The epic John is least sure of is E04, because questionnaires, videos and assessments vary the most.

## Deferred decisions and risks

Closed: OQ-1 — Link expiry (hiring manager, 2026-12-15: no time-based expiry; revoked or role Filled or Closed).

| ID | Decision or question | Settled by | Needed by |
|---|---|---|---|
| **OQ-2 — Assessment result fields** | The exact result fields for Enneagram, DISC, Working Genius and StrengthsFinder | Hiring manager with Sally (UX) | Before E04 |
| **OQ-3 — Questionnaire timing** | Whether the questionnaire is part of applying or sent afterward | Hiring manager | Before E04 |
| **OQ-4 — Retention and state law** | Employee count (federal thresholds), state rules, retention period. Placeholder in use: 1 year (hiring manager, 2026-12-15). Added 2026-12-15: what a hired person's record must keep, and for how long; until answered, Hired applications are exempt from the purge. Also: how long a new hire's emergency contact (a third party's name and phone, E08) may be kept | Church's employment lawyer | Before real purges matter (E06 ships with the placeholder) |
| **OQ-6 — Hosting and stack** | Where the app runs, and how email and files are handled | Winston (architect) | Before E01 |
| **OQ-7 — Hanging limit** | Whether 14 days is the right no-contact limit | Hiring manager | Before E05 |
| **OQ-8 — HR program** | Answered 2026-12-23: the app grows into a staff portal with modules, and basic staff records come in (step 5 of the build order under Scope). Replaces the 2026-12-15 answer, hiring plus onboarding only | Hiring manager | Closed |

**Risks to the whole**

| Risk | What is being done |
|---|---|
| A forwarded share link exposes the church's deliberations | The link stays by choice; links expire and can be revoked, pages are never indexed, and every access is recorded |
| Sensitive data in a small self-built app | The architecture must cover storage encryption, backups and access logging |
| Buying may cost less than building (about $1,000–$3,000 a year for a commercial tool) | The church builds for control and church-specific steps, and leaves payroll, taxes, benefits and time clocks with the current provider; it revisits if upkeep grows |
| One person maintains the app | Keep the stack simple and the hosting managed |
