---
title: "Candidate profiles and notes"
template: prd-epic
version: 1.2.0
status: draft
created: "2026-12-14"
updated: "2026-12-14"
sources:
  - ../epic-candidate-profiles-and-notes.md
  - ../../../prd-hiring-dashboard/prd-hiring-dashboard.md
  - ../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - ../../epic-accounts-and-permissions/tickets/story-admin-manages-users-and-app-roles-and-every-access-is-record.md
  - ../../../../../docs/brand/DESIGN.md
---

# Candidate profiles and notes

## Table of Contents

## Context
<!-- open -->

**Parent:** [Hiring dashboard PRD](../../../prd-hiring-dashboard/prd-hiring-dashboard.md), [Epic map, E02](../../../prd-hiring-dashboard/prd-hiring-dashboard.md#e02-candidate-profiles-and-notes).

**Objective:** The hiring manager creates a role, adds candidates by hand, and keeps each candidate's documents, notes and stage in one profile.

**Owns:** **Role setup (CAP-1)** for roles, their flags and their stages (candidate steps go to E04); **Candidate record (CAP-2)**.

**Moves:** **No attachments (OKR-3)**. The OKR's Good band (0 documents emailed) needs the share link from E03. This epic's bar, set by the hiring manager: **every document for a hire lives in its profile.**

**Binding invariants:** **Shared by choice (INV-1)**, **Kept one year (INV-6)**, **Every access recorded (INV-9)**, **Data protected (INV-10)**.

**Out for this epic:** _pending_

**Reference product:** the hiring manager wants candidate handling to mirror BambooHR's applicant tracking, within the parent's rules (no numeric scoring).

## Invariants
<!-- open -->

## Journeys and flows
<!-- open -->

## Requirements
<!-- open -->

## Rules, edge cases and failure modes
<!-- open -->

| Case | What the product does |
|---|---|
| Who reads notes | The hiring manager and interviewers each read every note on an application, their own and each other's. |
| Editing notes | A note's author can edit it freely after saving. |
| Stage change | The person moving a candidate records a reason with the move. |
| Decline | The hiring manager records a reason with every decline. |
| History | The profile shows every stage change, document added and note, with who and when. |

## Instrumentation
<!-- open -->

## Seams
<!-- open -->

## Product specifics
<!-- open -->

## Changes to the parent
<!-- open -->

## Chunky story slice map
<!-- open -->

## Open questions
<!-- open -->
