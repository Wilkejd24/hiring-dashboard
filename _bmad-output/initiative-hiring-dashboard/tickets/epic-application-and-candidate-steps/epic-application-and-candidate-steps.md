---
type: epic
title: "Application and candidate steps"
parent: initiative-hiring-dashboard
covers: ["CAP-1", "CAP-5", "CAP-6"]
okrs: ["OKR-1", "OKR-3"]
invariants: ["INV-3", "INV-4", "INV-8", "INV-9"]
sources:
  - _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md
companions:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps.md
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - docs/brand/DESIGN.md
after: [epic-candidate-profiles-and-notes]
refined: true
status: done
risk: high
---

# Application and candidate steps

## Description

Candidates apply through a public form and complete the steps each role uses: questionnaire, intro video link and assessments. Scope comes from the [PRD Epic map](_bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md); governing decisions are AD-5, AD-6, AD-10 in the [architecture spine](_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md).

## Outcome

Candidates apply through a public form and complete the steps each role uses: questionnaire, intro video link and assessments.

## OKRs

| ID | Measure | Passable | Good | How measured | Owning stories |
| --- | --- | --- | --- | --- | --- |
| OKR-1 | Applicants acknowledged within 1 business day | 90% | 100% | Message sent time minus application time (E04-REQ-15) | S5 |
| OKR-3 | Applicant documents emailed as attachments | 3 or fewer | 0 | Steps, resumes and results arrive in the profile (E04-REQ-08, 36) | S1, S3, S4 |

## Requirements

Full text and decisions in the [epic PRD](prd-epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps.md).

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
- **E04-REQ-15 (OKR-1) — Acknowledgment:** WHEN an application is created, the hiring dashboard shall email the applicant an acknowledgment within 1 minute and record it as a Message (AD-7).
- **E04-REQ-16 — Failed acknowledgment:** IF the acknowledgment cannot be sent, THEN the hiring dashboard shall record it as Failed and show it on the profile.
- **E04-REQ-17 — Personal link:** The hiring dashboard shall give each application one personal link that opens only that application's page (AD-10, INV-8).
- **E04-REQ-18 — Link lifetime:** IF a newer link of the same application has been opened, or the application ended more than 30 days ago, THEN the hiring dashboard shall refuse it and offer "Email me my link again" (D3).
- **E04-REQ-19 — Link again:** WHEN someone asks for their link again with an email, the hiring dashboard shall email a fresh link for each of that person's live applications, keep the old links working until a newer one is opened, and show the same confirmation whether or not the email is known.
- **E04-REQ-20 — Own page only:** The hiring dashboard shall show on the personal page only the role, the steps, their states and the applicant's own submissions.
- **E04-REQ-21 — Hidden:** The hiring dashboard shall keep personal pages out of search engines and out of the browser's address history after the first open (INV-3).
- **E04-REQ-22 — Steps per role:** The hiring dashboard shall let the hiring manager add, remove, rename, order and describe a role's steps: questionnaire, intro video, assessments.
- **E04-REQ-23 — Questions:** The hiring dashboard shall let the hiring manager write a questionnaire's questions, each short or long, required or optional.
- **E04-REQ-24 — Form questions:** The hiring dashboard shall let the hiring manager add up to 10 short questions to the application form.
- **E04-REQ-25 — Form assessments:** The hiring dashboard shall offer every applicant, on the application form, the five optional assessments of D2, the same for every role.
- **E04-REQ-26 — Versioned:** WHEN steps, form questions or form assessments change on a role past Draft, the hiring dashboard shall save a new setup version, and existing applications keep theirs (AD-5).
- **E04-REQ-27 — Open on apply:** WHERE a step is marked "open right after applying", the hiring dashboard shall make it To do on the personal page as soon as the application is created (D1).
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
- **E04-REQ-38 — Every access recorded:** The hiring dashboard shall record every public submission, personal page view, step submission and staff step action as an audit event, with ids, enum values and counts only (AD-4, AD-15).
- **E04-REQ-39 — Permissions:** IF an interviewer tries to change step setup, send a step or record an assessment, THEN the hiring dashboard shall refuse and record it. Interviewers read steps and submissions.
- **E04-REQ-40 — No applicant data in logs:** The hiring dashboard shall keep names, emails, answers, links and tokens out of logs (`src/core/log.ts`).

## Invariants

- INV-3 (initiative)
- INV-4 (initiative)
- INV-8 (initiative)
- INV-9 (initiative)

## Done when

- A candidate applies and completes all steps with no email back and forth.

## Boundaries

- Non-goal: scope owned by sibling epics in the initiative"s Epic map.

## References

- parent — _bmad-output/initiative-hiring-dashboard/initiative-hiring-dashboard.md, section Capabilities
- prd — _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md, section Epic map
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, section Capability map

## Stories

| # | Story | Covers |
|---|---|---|
| 4.1 | [Apply for an open role](tickets/story-apply-for-an-open-role.md) | E04-REQ-01–14, 38–40 |
| 4.2 | [The applicant's own page](tickets/story-the-applicants-own-page.md) | E04-REQ-17–21, 38, 40 |
| 4.3 | [Role steps and the questionnaire](tickets/story-role-steps-and-the-questionnaire.md) | E04-REQ-04, 22–24, 26–32, 36–40 |
| 4.4 | [Intro video and assessments](tickets/story-intro-video-and-assessments.md) | E04-REQ-25, 33–40 |
| 4.5 | [Acknowledgment](tickets/story-acknowledgment.md) | E04-REQ-15, 16, 38, 40 |

All 40 requirements covered. Build order 4.1 → 4.5, each on the previous story's branch.

## Notes

- 2026-12-15: refined (lean, per BMad HQ). Hiring-manager questions Q1–Q8 sent with recommendations; the build follows the recommended options until answered (epic PRD, Decisions).
- Migrations: each story adds one, numbered at PR time after main's last; Epics 3 and 5 are adding migrations in parallel.
- 2026-12-15: hiring manager answered Q2 (fixed set of five assessments incl. Other, all optional, no per-role choice) and Q3 (personal link confirmed). BMad HQ ruled Epic 5 owns messages: the acknowledgment moved from 4.1 to new story 4.5, built on Epic 5's comms.
