# Committee and consistory votes are append-only; a correction adds a row

**Context.** The hiring manager records the committee vote and the consistory vote (E03-REQ-42..48). Votes are a governance record for the church, and a wrong entry must still be correctable.

**Decision.** A vote row is never changed. A second vote of the same body is a correction and needs a reason. The newest row (by `recorded_at`, then id) is the current vote. Earlier rows stay listed and in History. Migration `0023_committee_feedback_and_votes` revokes UPDATE on `application_vote` from `hiring_app`. DELETE stays granted, because Epic 6's retention purge removes the rows.

**Why.** The database itself refuses to rewrite a recorded vote, and the purge still works. Source: [story 3.4 plan](../../_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/tickets/story-committee-feedback-and-both-votes-plan.md); commit `68abf1b` (#55). Governs E03-REQ-42 to E03-REQ-48.
