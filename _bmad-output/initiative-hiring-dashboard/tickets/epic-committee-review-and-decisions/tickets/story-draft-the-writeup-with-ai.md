---
id: 2
type: story
title: "Draft the writeup with AI"
parent: epic-committee-review-and-decisions
covers: [E03-REQ-08, E03-REQ-09, E03-REQ-10, E03-REQ-11, E03-REQ-12, E03-REQ-13, E03-REQ-14, E03-REQ-54, E03-REQ-55, E03-REQ-51, E03-REQ-52, E03-REQ-53]
okrs: []
invariants: [INV-1, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: true
risk: medium
---

# Draft the writeup with AI

## Description

In the writeup editor, Draft with AI fills the four sections from the candidate's profile, document text and staff notes, through the Claude API. Nothing is saved until a person saves; the history then says the writeup was drafted with AI. A person adds the Anthropic API key as a Worker secret.

## Requirements

- **E03-REQ-08 — Draft with AI:** WHEN the hiring manager selects Draft with AI, the hiring dashboard shall fill the writeup editor with a four-section draft.
- **E03-REQ-09 — Draft inputs:** The hiring dashboard shall send the AI service only the name, role title, stage, document text and staff notes.
- **E03-REQ-10 — Draft not saved:** The hiring dashboard shall save an AI draft only when a person saves the writeup.
- **E03-REQ-11 — Drafted with AI:** WHEN a person saves a writeup that started from an AI draft, the hiring dashboard shall record "drafted with AI" in the history.
- **E03-REQ-12 — No key:** IF no AI key is set, THEN the hiring dashboard shall hide Draft with AI.
- **E03-REQ-13 — AI failure:** IF the AI service fails or takes longer than 60 seconds, THEN the hiring dashboard shall show an error and keep the editor's text.
- **E03-REQ-14 — No AI text in logs:** The hiring dashboard shall write no prompt or response text to any log or audit event.
- **E03-REQ-54 — AI disclosure:** The launch check shall list that applicant text goes to Anthropic's API to draft writeups.
- **E03-REQ-55 — AI calls recorded:** WHEN the hiring manager requests an AI draft, the hiring dashboard shall record the request in the access log without its text.
- **E03-REQ-51, E03-REQ-52, E03-REQ-53:** through the data access layer; admins as hiring manager; an interviewer's draft request refused and recorded.
- **Replace typed text:** IF the editor already holds typed text, THEN the hiring dashboard shall ask before replacing it with a draft.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-9` (Every access recorded)
- Must not change: story 3.1's save rules (version check, permission, history); the draft goes through the same save.
- Must not change: no share link (3.3), no feedback or votes (3.4); committee feedback is never an AI input.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E03-REQ-08, E03-REQ-10 | Draft with AI on a profile (adapter mocked) | Editor holds the four mocked texts; nothing stored until Save | Integration and end-to-end test |
| E03-REQ-09 | Build the input for a candidate with email, phone, rating, removed document and committee data | Input holds name, role, stage, non-removed document text and notes only; caps applied | Unit test |
| E03-REQ-11 | Save after a draft | History "saved the writeup (drafted with AI)" (`writeup_drafted_ai`) | Integration test |
| E03-REQ-12 | No `ANTHROPIC_API_KEY` | No Draft with AI button | End-to-end test |
| E03-REQ-13 | Adapter throws, times out, refuses, or returns bad JSON | Error message; editor text unchanged; no event other than the request | Integration test |
| E03-REQ-14, E03-REQ-55 | Any draft | `writeup.drafted` with ids and counts; no prompt or response text in audit or console | Integration test |
| E03-REQ-53 | Interviewer requests a draft | Refused and recorded; adapter not called | Negative test |

Verify: On the deployed preview, the hiring manager drafts a synthetic candidate's writeup with AI, edits and saves it, and the history says drafted with AI; with the key removed the button is gone.

## References

- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md (E03-UJ-1, Decisions, Rules)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md (AI and probabilistic boundaries, AD-32)

## Notes

- Decision: 2026-12-15 model `claude-sonnet-5-5` (hiring manager named "the latest Sonnet"), server-side refusal fallback `fallbacks: "default"`, structured JSON output, effort `medium`.
- Person step: create an API key in the Anthropic Console; `npx wrangler secret put ANTHROPIC_API_KEY --env preview`; add the AI-drafting line to the launch-check notes.
- Decision: 2026-12-15 quick review (BMad HQ).
