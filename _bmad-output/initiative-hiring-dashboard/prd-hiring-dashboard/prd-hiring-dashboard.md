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

**Committee access.** The personnel committee sees everything about a candidate.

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

**Never (for now)**

- Numeric interview scoring. The church does not score candidates.

**Later**

- Sign-in for Chad, and roles and permissions for specific people. This comes in when Chad needs his own sign-in, or when access must differ by person.

## Invariants

<!-- open -->

## Shared nouns and seams

<!-- open -->

## Journeys

<!-- open -->

**UJ-1 — From interview to committee** (draft, from the user's telling)

1. The hiring manager and Chad interview a candidate. Each of them keeps notes.
2. They write up the candidate together: what they think of the candidate, and which areas the committee should ask about.
3. The hiring manager shares the writeup with the personnel committee. Today this goes by email with PDFs; in the new tool it goes by private link.
4. [ASSUMPTION: the committee asks its questions, then helps make the hiring decision.]

## Capabilities Matrix

<!-- open -->

## Epic map

<!-- open -->

## Deferred decisions and risks

<!-- open -->
