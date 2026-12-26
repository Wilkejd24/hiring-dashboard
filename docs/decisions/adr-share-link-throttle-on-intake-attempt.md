# Share-link throttling reuses Epic 4's intake_attempt table

**Context.** Share links need three throttles: unknown tokens per address (E03-REQ-33), names per address per link, and recorded opens per address per link. Epic 4 already had a throttle table, `intake_attempt`, with a purge.

**Decision.** Share links write `intake_attempt` rows with the new kinds `share_link_miss`, `share_link_name` and `share_link_open`. No new table was added. Addresses come from `CF-Connecting-IP`; `data/http/client-address.ts` groups IPv6 addresses by /64.

**Why.** The plan chose one throttle store with one purge. It gives no further reason. The cost is a coupling between Epic 3 and Epic 4: the table's kind check lists both epics' kinds. Source: [story 3.3 plan](../../_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/tickets/story-share-candidates-by-private-link-plan.md), Implementation Notes; commit `1294824` (#52). Governs E03-REQ-33 and the threat-model rows on link guessing and flooding.
