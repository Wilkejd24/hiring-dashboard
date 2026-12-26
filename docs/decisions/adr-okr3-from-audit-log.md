# The "Opened through a link" count is computed from the audit log

**Context.** The role page shows how many of a role's candidates link holders opened (OKR-3, E03-REQ-35).

**Decision.** The app stores no counter. It counts the distinct applications of the role that have an allowed `review.candidate_viewed` audit event.

**Why.** The plan chose this to avoid a second source of truth that could drift from the access log. The audit table is append-only, so the count cannot be edited. The cost is that `data/hiring/share-links.ts` reads the audit table for a product number. Source: [story 3.3 plan](../../_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/tickets/story-share-candidates-by-private-link-plan.md), Implementation Notes; commit `1294824` (#52). Governs OKR-3 and E03-REQ-35.
