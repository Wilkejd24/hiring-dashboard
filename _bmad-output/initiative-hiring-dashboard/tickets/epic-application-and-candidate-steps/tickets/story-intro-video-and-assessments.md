---
id: 4
type: story
title: "Intro video and assessments"
parent: epic-application-and-candidate-steps
covers: [E04-REQ-25, E04-REQ-33, E04-REQ-34, E04-REQ-35, E04-REQ-36, E04-REQ-37, E04-REQ-38, E04-REQ-39, E04-REQ-40]
okrs: [OKR-3]
invariants: [INV-8, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
after: [3]
refined: true
hitl: false
risk: medium
---

# Intro video and assessments

## Description

The applicant answers the intro video step with an `https` link and note, and records any of the fixed five assessments (PRD D2, hiring manager 2026-12-15: same for every role, all optional) on the application form or in the assessments step, each with optional result file and notes. The hiring manager records or corrects a result on the profile (supersede, not edit). Adds `assessment_result` (AD-E4-7).

## Requirements

E04-REQ-25, 33–40 (epic PRD).

## Verification

| Case | Input | Expected | Check |
|---|---|---|---|
| REQ-25, 34 | Apply with Enneagram type 4 wing 5, other four left blank | One result `source: form` on profile; nothing required | Integration + e2e |
| REQ-34 | Working Genius with 3 geniuses; CliftonStrengths with a theme not in the 34 | Refused with field message | Unit |
| REQ-33 | `http://` link; `javascript:` link; Loom https link | First two refused; third saved and shown as a new-tab link | Integration |
| REQ-34 files | Assessment PDF 3 MB; 12 MB PNG | First attached as document; second refused | Integration |
| REQ-35 | Staff corrects DISC | Old superseded, new shown, history entry | Integration |
| REQ-39 | Interviewer records a result | Refused and recorded | Integration |
