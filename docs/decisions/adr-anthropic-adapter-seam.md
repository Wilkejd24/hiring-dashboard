# Only data/platform/ai.ts calls the Anthropic API, and it logs no prompt or response

**Context.** Draft with AI (story 3.2) sends applicant text to Anthropic's Messages API. The hiring manager accepted this in launch-check item 10, on the condition that only named data is sent and nothing is logged.

**Decision.** Only `data/platform/ai.ts` imports `@anthropic-ai/sdk`. A lint rule refuses the package in every other file, other `data/platform` files included. The adapter turns off the SDK's own logging and logs only an error code. The access-log entry `writeup.drafted` holds ids and counts only. The draft is not stored until a person saves it. Tests use `AI_DRAFT_TRANSPORT=fake`, so the real API is never called. The key is the Worker secret `ANTHROPIC_API_KEY`.

**Why.** One file shows exactly which applicant data leaves the system. Source: [story 3.2 plan](../../_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/tickets/story-draft-the-writeup-with-ai-plan.md) and architecture AD-32; commit `e7d9cd9` (#48). Governs E03-REQ-08 to E03-REQ-14, E03-REQ-54 and E03-REQ-55.
