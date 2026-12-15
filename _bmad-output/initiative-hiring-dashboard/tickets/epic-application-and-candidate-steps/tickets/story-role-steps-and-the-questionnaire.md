---
id: 3
type: story
title: "Role steps and the questionnaire"
parent: epic-application-and-candidate-steps
covers: [E04-REQ-04, E04-REQ-22, E04-REQ-23, E04-REQ-24, E04-REQ-26, E04-REQ-27, E04-REQ-28, E04-REQ-29, E04-REQ-30, E04-REQ-31, E04-REQ-32, E04-REQ-36, E04-REQ-37, E04-REQ-38, E04-REQ-39, E04-REQ-40]
okrs: [OKR-3]
invariants: [INV-4, INV-8, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
after: [2]
refined: true
hitl: false
risk: medium
---

# Role steps and the questionnaire

## Description

The Setup tab gains a Steps editor (questionnaire, intro video, assessments; order, instructions, open on apply) and form questions, saved into the versioned setup definition (AD-E4-6). The apply page lists the steps (INV-4) and asks the form questions. From the profile the hiring manager sends a step or asks again; the applicant answers the questionnaire on their page; the profile and list show step states (AD-E4-7). Intro video and assessment steps can be configured here but are answered in S4.

## Requirements

E04-REQ-04 (steps part), 22–24, 26–32, 36–40 (epic PRD). New permission `candidate_step.manage`.

## Verification

| Case | Input | Expected | Check |
|---|---|---|---|
| REQ-22, 23, 24 | Add questionnaire with 3 questions and 2 form questions | Saved in the definition; stage editor still works and keeps them | Integration |
| REQ-26 | Change steps on an Open role | New version; existing applications keep theirs | Integration |
| REQ-04, 27 | Apply page | Steps listed in order before Submit; open-on-apply step To do after apply | Integration + e2e |
| REQ-28, 29 | Send questionnaire, answer with a required one missing, then complete | Email queued; refusal; then completed with answers on profile | Integration + e2e |
| REQ-31, 32 | Resubmit completed; Ask again | Refused and recorded; earlier answers kept, step To do | Integration |
| REQ-36, 37 | Profile and list | States, dates, history entries | Integration |
| REQ-39 | Interviewer sends a step | Refused and recorded | Integration |
