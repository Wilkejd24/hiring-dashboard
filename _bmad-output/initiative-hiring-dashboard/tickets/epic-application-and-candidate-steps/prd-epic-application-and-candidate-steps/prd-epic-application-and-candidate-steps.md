---
title: "Application and candidate steps"
template: prd-epic
version: 1.0.0
status: draft
created: "2026-12-15"
updated: "2026-12-15"
sources:
  - ../epic-application-and-candidate-steps.md
  - ../../../prd-hiring-dashboard/prd-hiring-dashboard.md
  - ../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - ../../epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md
  - ../../epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md
  - ../../../../../docs/brand/DESIGN.md
---

# Application and candidate steps

Lean by request of the hiring manager (build faster, fewer questions): decisions and requirements only. Items marked **[PENDING HM Qn]** are recommended, pending confirmation: they follow the recommendation sent to the hiring manager through BMad HQ on 2026-12-15 and change if the answer differs.

## Context

- **Parent:** [Hiring dashboard PRD](../../../prd-hiring-dashboard/prd-hiring-dashboard.md), Epic map E04.
- **Objective:** a candidate finds an open role, applies on a phone in 15 minutes or less, gets an acknowledgment at once, and completes the role's steps (questionnaire, intro video link, assessments) from a personal page, with no email back and forth.
- **Owns:** Application intake (CAP-5); Candidate steps (CAP-6); the per-role step and form-question setup of Role setup (CAP-1).
- **Moves:** Acknowledged (OKR-1): every application gets an acknowledgment within 1 minute. No attachments (OKR-3): resumes, questionnaires, videos and assessment results arrive in the profile, never by email.
- **Counter-metric:** a typical applicant finishes the form in 15 minutes or less.
- **Binding invariants:** Hidden from outsiders (INV-3), Process is clear (INV-4), Applicant sees own only (INV-8), Every access recorded (INV-9); Shared by choice (INV-1) and Data protected (INV-10) through Epic 2's document rules.
- **Out:** messages other than the acknowledgment and step emails (E05), share links (E03), retention and purge (E06), job-board posting (Later).

## Decisions (from the hiring manager's answers, or recommended and pending)

| ID | Decision | Status |
|---|---|---|
| D1 | The public form stays short. Questionnaire, intro video and assessment steps live on the applicant's personal page; the hiring manager sends each step from the profile. A role can mark a step "open right after applying". | [PENDING HM Q1] |
| D2 | The assessment set is fixed and the same for every role: Enneagram (type 1–9, optional wing); DISC (primary D/I/S/C, optional secondary); Working Genius (2 geniuses, 2 competencies, 2 frustrations from the six); CliftonStrengths (top 5 of the 34 themes); "Other" with a name and free-text result. Every assessment and field is optional, never required; each can add a result file and notes. No per-role choice. | Decided by the hiring manager 2026-12-15 (Q2, with the "Other" correction) |
| D3 | Personal link (confirmed): emailed in the acknowledgment; works until the application ends plus 30 days; "Email me my link again" sends a fresh link; the old link keeps working until the applicant opens a newer one, which ends every older link (so someone who only knows the email can't lock the applicant out); only a hash is stored. The page shows only the applicant's steps and what they sent: never stage, rating, notes or history. | Decided by the hiring manager 2026-12-15 (Q3; link rule confirmed after story 4.2's review) |
| D4 | Form fields: name, email, phone (optional), resume (required, PDF or Word, up to 10 MB), cover letter (optional, same rule), the role's completed-assessment fields, the role's own short questions. No birth date, address, photo or demographic questions. A privacy notice above Submit. | [PENDING HM Q4] |
| D5 | The public form never changes an existing person's details. The same email in the same role creates nothing new; the screen always says the same thing; the email carries the existing link. Another role links to the same person (E02-REQ-13). | [PENDING HM Q5] |
| D6 | Spam: Cloudflare Turnstile, a honeypot field and per-address rate limits. | [PENDING HM Q6] |
| D7 | `/jobs` lists roles that are Open and set to take applications online, each with a public description; the apply page lists "What happens next" before Submit. Job pages may be indexed; every applicant page stays hidden. | [PENDING HM Q7] |
| D8 | Acknowledgment: fixed text now (role, next steps, personal link, reply-to the hiring manager); an editable template once E05's templates exist. Sent through Epic 5's `src/comms` in its own story (S5). | [PENDING HM Q8]; placement ruled by BMad HQ 2026-12-15 |
| D9 | A submitted step is final for the applicant; the hiring manager can reopen it ("Ask again") with the same send action. | Decided by John (keeps what the committee read stable) |
| D10 | Video arrives as an `https` link only, opened in a new tab; nothing is embedded or fetched from the host. | Decided by John (no third-party tracking on staff pages) |

## Journeys

**E04-UJ-1 — Apply.** Sam opens the church website's link to `/jobs` on a phone, opens "Youth Pastor", reads the description and "What happens next", fills in name, email, resume and any assessments Sam has taken, and submits. The page says "Thanks — check your email." Within a minute Sam gets the acknowledgment with a personal link. The hiring manager sees Sam in the role's list as "Applied", with the resume in the profile.

**E04-UJ-2 — Personal page.** Sam opens the link. The page shows the role, the steps and their state ("Waiting for the church", "To do", "Sent"). Sam loses the email and uses "Email me my link again".

**E04-UJ-3 — Set up steps.** On the role's Setup tab, the hiring manager adds a questionnaire (eight long questions), an intro video request and an assessments step, adds two short form questions, and orders the steps. Saving past Draft makes a new setup version (AD-5).

**E04-UJ-4 — Steps.** After reviewing Sam, the hiring manager sends the questionnaire from the profile. Sam gets an email, answers on the personal page and submits. The profile shows the answers. The hiring manager sends the video step; Sam pastes a Loom link. The hiring manager records a DISC result Sam brought to the interview.

## Requirements

**Public listing and form (S1)**
- **E04-REQ-01 — Take applications online:** The hiring dashboard shall let the hiring manager turn "Take applications online" on or off for each role, and write its public description.
- **E04-REQ-02 — Job list:** The hiring dashboard shall list on `/jobs`, without sign-in, each role that is Open with "Take applications online" on, with title and description.
- **E04-REQ-03 — Not taking applications:** IF a visitor opens the apply page of a role that is not Open or has online applications off, THEN the hiring dashboard shall say the role is not taking applications and show no form.
- **E04-REQ-04 — Process shown:** The hiring dashboard shall show, on the apply page before Submit, the hiring process and the role's candidate steps in order (INV-4).
- **E04-REQ-05 — Form fields:** The hiring dashboard shall ask for name, email and resume (required), phone and cover letter (optional) (D4).
- **E04-REQ-06 — Files:** IF a resume or cover letter is not PDF, `.docx`, `.doc` or `.odt`, or exceeds 10 MB, THEN the hiring dashboard shall refuse the submission and name the file's problem.
- **E04-REQ-07 — Privacy notice:** The hiring dashboard shall show, above Submit, who sees the application and how long it is kept.
- **E04-REQ-08 — Applied:** WHEN a valid application is submitted, the hiring dashboard shall create the person and an application with origin "Applied", in the role's first stage, on the current setup version, with the files as documents.
- **E04-REQ-09 — Same person:** WHEN the email matches an existing person, the hiring dashboard shall link the application to that person and leave the person's saved details unchanged (D5).
- **E04-REQ-10 — Already applied:** IF the email already has an application for the role, THEN the hiring dashboard shall create nothing, show the usual confirmation, and email the existing personal link (D5).
- **E04-REQ-11 — Same answer for all:** The hiring dashboard shall show the same confirmation for a new application, a repeat application and a rate-limited one.
- **E04-REQ-12 — Bots:** IF the Turnstile check fails or the hidden field is filled, THEN the hiring dashboard shall save nothing.
- **E04-REQ-13 — Rate limits:** IF one network address submits more than 10 applications in an hour, or one email more than 3 to one role in a day, THEN the hiring dashboard shall save nothing more from it in that window.
- **E04-REQ-14 — Phone first:** The hiring dashboard shall make the job list, apply page and personal page usable at 360 px wide with touch targets of at least 44 px.

**Acknowledgment (S5) and personal page (S2)**
- **E04-REQ-15 (OKR-1) — Acknowledgment:** WHEN an application is created, the hiring dashboard shall email the applicant an acknowledgment within 1 minute and record it as a Message (AD-7).
- **E04-REQ-16 — Failed acknowledgment:** IF the acknowledgment cannot be sent, THEN the hiring dashboard shall record it as Failed and show it on the profile.
- **E04-REQ-17 — Personal link:** The hiring dashboard shall give each application one personal link that opens only that application's page (AD-10, INV-8).
- **E04-REQ-18 — Link lifetime:** IF a newer link of the same application has been opened, or the application ended more than 30 days ago, THEN the hiring dashboard shall refuse it and offer "Email me my link again" (D3).
- **E04-REQ-19 — Link again:** WHEN someone asks for their link again with an email, the hiring dashboard shall email a fresh link for each of that person's live applications, keep the old links working until a newer one is opened, and show the same confirmation whether or not the email is known.
- **E04-REQ-20 — Own page only:** The hiring dashboard shall show on the personal page only the role, the steps, their states and the applicant's own submissions.
- **E04-REQ-21 — Hidden:** The hiring dashboard shall keep personal pages out of search engines and out of the browser's address history after the first open (INV-3).

**Step setup (S3)**
- **E04-REQ-22 — Steps per role:** The hiring dashboard shall let the hiring manager add, remove, rename, order and describe a role's steps: questionnaire, intro video, assessments.
- **E04-REQ-23 — Questions:** The hiring dashboard shall let the hiring manager write a questionnaire's questions, each short or long, required or optional.
- **E04-REQ-24 — Form questions:** The hiring dashboard shall let the hiring manager add up to 10 short questions to the application form.
- **E04-REQ-25 — Form assessments:** The hiring dashboard shall offer every applicant, on the application form, the five optional assessments of D2, the same for every role.
- **E04-REQ-26 — Versioned:** WHEN steps, form questions or form assessments change on a role past Draft, the hiring dashboard shall save a new setup version, and existing applications keep theirs (AD-5).
- **E04-REQ-27 — Open on apply:** WHERE a step is marked "open right after applying", the hiring dashboard shall make it To do on the personal page as soon as the application is created (D1).

**Doing the steps (S3, S4)**
- **E04-REQ-28 — Send a step:** WHEN the hiring manager sends a step, the hiring dashboard shall make it To do on the personal page and email the applicant the link.
- **E04-REQ-29 — Questionnaire:** The hiring dashboard shall let the applicant answer and submit the questionnaire, refusing a submission with a required answer missing.
- **E04-REQ-30 — Draft kept:** The hiring dashboard shall keep the applicant's unsent answers on their device until submitted.
- **E04-REQ-31 — Final once sent:** IF an applicant tries to change a submitted step, THEN the hiring dashboard shall refuse it (D9).
- **E04-REQ-32 — Ask again:** WHEN the hiring manager asks again for a submitted step, the hiring dashboard shall keep the earlier submission in the profile and make the step To do again.
- **E04-REQ-33 — Intro video:** The hiring dashboard shall let the applicant submit one `https` link with an optional note for the intro video step (D10).
- **E04-REQ-34 — Assessments:** The hiring dashboard shall let the applicant, on the form or in the assessments step, record any of the five assessments with its fields, an optional result file (PDF, JPEG or PNG, up to 10 MB) and notes (D2).
- **E04-REQ-35 — Staff record:** The hiring dashboard shall let the hiring manager record or correct an assessment result on the profile.
- **E04-REQ-36 (OKR-3) — On the profile:** The hiring dashboard shall show each step's state, dates and submission on the profile, and each step's state on the role's candidate list.
- **E04-REQ-37 — History:** The hiring dashboard shall add each application, step sent, step submitted and assessment recorded to the profile history.

**Access and records**
- **E04-REQ-38 — Every access recorded:** The hiring dashboard shall record every public submission, personal page view, step submission and staff step action as an audit event, with ids, enum values and counts only (AD-4, AD-15).
- **E04-REQ-39 — Permissions:** IF an interviewer tries to change step setup, send a step or record an assessment, THEN the hiring dashboard shall refuse and record it. Interviewers read steps and submissions.
- **E04-REQ-40 — No applicant data in logs:** The hiring dashboard shall keep names, emails, answers, links and tokens out of logs (`src/core/log.ts`).

## Rules and edge cases

| Case | What happens |
|---|---|
| Role moves to On Hold, Filled or Closed | The form closes (REQ-03); personal pages and open steps still work. |
| Setup changes after Sam applied | Sam's steps follow Sam's version; new steps reach only new applications. |
| Application declined | The personal page shows "This application is closed", with no reason; steps can't be submitted. |
| Staff add a candidate by hand with an email | No acknowledgment; the hiring manager can send steps, which emails the personal link. |
| Candidate with no email | Steps can't be sent (E02-REQ-15 warning). |
| Resume upload succeeds, database fails | Stored files are deleted; nothing is saved (Epic 2 rule). |
| Email fails | The application stands; the Message is Failed and shown on the profile (REQ-16). |

## Instrumentation

| Measure | Record | Read by |
|---|---|---|
| OKR-1 | Message `sent_at` minus `application.created_at` for acknowledgments | Hiring manager at each hire's close (E05 builds the report) |
| Counter-metric | Time from apply page open to submit, as a count bucket in the audit details | Hiring manager |
| OKR-3 | Steps completed in the app per application | Profile and list |

## Seams

| Other side | Need or offer |
|---|---|
| E02 | Uses role, setup version, `addCandidateTx`, document upload rules, history. Adds `applied` origin use (already in the enum). |
| E05 (parallel) | E05 owns Message, its table and `src/comms` (AD-7; BMad HQ ruling 2026-12-15). Epic 4 creates no message table. The acknowledgment (S5), link emails (S2) and step emails (S3) send through E05's send-and-record; a story ready before E05's 5.1 merges is based on 5.1's branch and says so. |
| E03 (parallel) | Share-link pages may show step submissions later; no change here. |
| E06 | New tables are applicant data to purge; personal links die with the application. |
| Church website | Links to `/jobs`. |
| Cloudflare Turnstile | Person step: site key and secret. Without the secret, the honeypot and rate limits still run. |

## Story slice map

| Story | Outcome | Reqs |
|---|---|---|
| **S1 — Apply for an open role** | `/jobs`, the apply form with resume, spam controls, Applied candidates in the role; confirmation screen "check your email" | 01–14, 38–40 (S1 part) |
| **S2 — The applicant's own page** | Personal link in the acknowledgment, the page, link again | 17–21 |
| **S3 — Role steps and the questionnaire** | Step and form-question setup, versioning, process shown, send a step, questionnaire answered and shown | 04 (steps part), 22–24, 26–32, 36, 37, 39 |
| **S4 — Intro video and assessments** | Video link step; the five assessments on the form, as a step and recorded by staff | 25, 33–35 |
| **S5 — Acknowledgment** | The acknowledgment email with the personal link, sent and recorded through Epic 5's comms | 15, 16 |

Order: S1 → S2 → S3 → S4 → S5, each on the previous one's code; S5 also needs Epic 5's 5.1. All 40 requirements are owned; 38–40 apply to every story.

## Open questions

Q1–Q8 sent to the hiring manager 2026-12-15. Answered: Q2 (fixed set of five, all optional), Q3 (personal link confirmed). Q1 and Q4–Q8: recommended, pending confirmation.
