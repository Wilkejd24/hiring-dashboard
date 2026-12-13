---
title: "Hiring dashboard"
template: prd
status: draft
created: "2026-12-13"
updated: "2026-12-13"
sources:
  - ../../research-applicant-tracking-system-features/research-applicant-tracking-system-features.md
  - ../../../docs/brand/DESIGN.md
---

# Hiring dashboard

## Table of Contents

<!-- open -->

## Problem and users

<!-- open -->

**Readers and inputs.** This document is for the hiring manager, Chad, the builders and the coding agents. It builds on the [applicant tracking research](../../research-applicant-tracking-system-features/research-applicant-tracking-system-features.md) and the [CCC design system](../../../docs/brand/DESIGN.md).

**Who it serves.**

- **Hiring manager (the user):** runs most of the hiring at Christ Community Church.
- **Chad:** the most frequent co-interviewer. He needs access to applicants.
- **Personnel committee:** receives resumes, interview notes and other applicant information, and helps make hiring decisions.
- **Applicants:** the people applying for church roles.

**The problem today.** The hiring manager emails documents and PDFs to the personnel committee for each candidate. A shared link would replace that. [ASSUMPTION: notes, scores and applicant status live in separate files and inboxes, so no single place shows where a hire stands.]

**Who sees applicant information.** Everyone in the hiring process can see applicant information: the hiring manager, Chad, the personnel committee and the consistory. The church trusts these teams. The risk is a forwarded link: outsiders would then see the church's decision making and the questions it has about people.

**What candidates are owed.** Clarity about the application and interview process and about how the decision is made. Every candidate is treated well.

**The decision.** The personnel committee votes, and then the consistory votes to hire.

**Volume.** The church makes 2 to 3 hires a year at most.

**Roles differ.** Some roles are ministerial, and some work with minors. This depends on the role.

## OKRs

<!-- open -->

[ASSUMPTION: every key result below is John's proposal. The user has not reacted to any band yet.]

**Objective 1: every applicant hears back from the church.**

| ID | Measure | Today | Passable | Good | Excellent | How measured, when read | Epics |
|---|---|---|---|---|---|---|---|
| **OKR-1 — Acknowledged** | Share of applicants who get an acknowledgment within 1 business day of applying | Unknown | 90% | 100% | 100%, within 1 hour | Email log in the tool, read at each hire's close | TBD |
| **OKR-2 — Closed loop** | Share of applicants who get a decision message within 5 business days of the hire decision | Unknown | 90% | 100% | 100%, within 2 business days | Email log in the tool, read at each hire's close | TBD |

**Objective 2: the committee decides from one place, not email attachments.**

| ID | Measure | Today | Passable | Good | Excellent | How measured, when read | Epics |
|---|---|---|---|---|---|---|---|
| **OKR-3 — No attachments** | Applicant documents emailed as attachments during a hire | All of them | 3 or fewer | 0 | 0 | Hiring manager's count at each hire's close | TBD |

**Counter-metrics.**

- **Application length** keeps OKR-1 and OKR-2 honest: a typical applicant finishes the form in 15 minutes or less.
- **Admin time** keeps OKR-3 honest: the hiring manager's own estimate of hours spent on hiring admin, compared with the previous hire.

## Scope and non-goals

<!-- open -->

**In now**

- The hiring manager shares candidates with Chad and the personnel committee through a private link, with no sign-in.
- Customizable candidate steps, set per role:
  - A longer questionnaire sent to candidates as an initial step.
  - A request for a recorded intro video.
  - Assessments, with a place to record each assessment and its results.

**Never (for now)**

- Numeric interview scoring. The church does not score candidates.

**Later**

- Sign-in for Chad, and roles and permissions for specific people. This comes in when Chad needs his own sign-in, or when access must differ by person.

## Invariants

<!-- open -->

[ASSUMPTION: John drafted these rules from the user's words. The user has not confirmed them yet.]

- **INV-1 — Shared by choice:** The hiring dashboard shall show applicant information only to the hiring manager and to holders of a share link the hiring manager created.
- **INV-2 — Dead links stay dead:** IF a share link is revoked or expired, THEN the hiring dashboard shall refuse access to every page behind that link.
- **INV-3 — Hidden from outsiders:** The hiring dashboard shall block search engines from indexing every applicant page and every shared page.
- **INV-4 — Process is clear:** The hiring dashboard shall show every applicant the steps of the hiring process before the applicant submits an application.
- **INV-5 — Nobody left hanging:** IF an applicant gets no message for 14 days while the applicant's application is open, THEN the hiring dashboard shall flag the applicant to the hiring manager.
- **INV-6 — Kept one year:** The hiring dashboard shall keep each applicant's records for at least 1 year after the hiring decision for the role.
- **INV-7 — Church owns the data:** The hiring dashboard shall let the hiring manager export every applicant record, with documents, at any time.

## Shared nouns and seams

<!-- open -->

[ASSUMPTION: John drafted this table. The user has not confirmed it.]

| Noun | What it is | Major states | Record held by |
|---|---|---|---|
| **Role** | A job the church is hiring for, with flags for ministerial and works-with-minors | Draft, Open, Closed, Filled | Hiring dashboard |
| **Applicant** | One person, matched by email across roles | Active, Archived, Purged | Hiring dashboard |
| **Application** | One applicant applying for one role | Stage (see below); outcome Hired, Declined, Withdrew | Hiring dashboard |
| **Document** | A resume or other file attached to an application | Stored, Purged | Hiring dashboard |
| **Note** | An interviewer's notes on an application (hiring manager or Chad) | Draft, Saved | Hiring dashboard |
| **Candidate writeup** | The joint view of the hiring manager and Chad, plus the questions for the committee | Draft, Shared | Hiring dashboard |
| **Committee feedback** | The committee's feedback on a candidate, saved with the profile | Saved | Hiring dashboard |
| **Vote** | A committee or consistory decision on a candidate | Recommended, Declined; Approved, Declined | Hiring dashboard |
| **Share link** | A private link that opens a role's candidates for reviewers | Active, Expired, Revoked | Hiring dashboard |
| **Candidate step** | A customizable item the church asks of a candidate: questionnaire, intro video or assessment [ASSUMPTION: one shared noun covers all three] | Not sent, Sent, Completed, Recorded | Hiring dashboard |
| **Message** | An email from the church to an applicant | Queued, Sent, Failed | Hiring dashboard and the email service |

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
| Email service | Messages to applicants, and share links to reviewers | [ASSUMPTION: chosen in architecture] |
| Applicant's inbox | Acknowledgment, updates, decision | The applicant |

## Journeys

<!-- open -->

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

<!-- open -->

## Epic map

<!-- open -->

## Deferred decisions and risks

<!-- open -->
