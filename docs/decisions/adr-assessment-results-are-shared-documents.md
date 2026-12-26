# Assessment results are shared like any other document

**Context.** Epic 4's assessments step stores a candidate's result files (DISC, MBTI and similar) as ordinary application documents (E04-REQ-34). Epic 3 shows a candidate's documents to share-link holders (E03-REQ-27) and sends document text to Anthropic for Draft with AI (E03-REQ-09). Epic 4's PRD left this overlap "for later". The Epic 3 retrospective (F-R1) found that nobody had decided it.

**Decision.** Assessment result files stay ordinary documents. A committee or consistory member with a share link to the candidate can open them. Draft with AI includes their text, within the same 60,000-character document cap.

**Why.** The hiring manager chose this on 2026-12-15, through BMad HQ (retrospective Open question Q1, option a): the committee should see the same documents staff see. Launch-check item 10 already covers document text sent to Anthropic. Sources: [Epic 3 retrospective](../../_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/epic-committee-review-and-decisions-retrospective.md), `data/hiring/steps.ts` (`attachResultFilesTx`), `data/hiring/share-links.ts` (`reviewCandidateTx`), `data/hiring/writeup-draft.ts`. Governs E03-REQ-09, E03-REQ-27 and E04-REQ-34.
