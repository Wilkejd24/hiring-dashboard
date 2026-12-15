# Anonymous refusals and applicant page views are recorded with caps

**Context.** INV-9 asks for every access to be recorded, and the audit log is append-only (no update or delete). The public application form and the applicant pages are reachable without an account, so bots could grow the permanent audit log without limit.

**Decision.** The app records an anonymous refusal (`intake.refused`, `applicant_link.refused`, `applicant_link.request_refused`) only while the requesting address has 20 or fewer refusals in the hour; after that it gives the same answer and records nothing. It records `applicant_page.viewed` and `applicant_link.opened` at most once per link per hour. Requests refused before the body is read (403, 411, 413) are not recorded.

**Why.** Stories 4.1 (review #2, #17) and 4.2 (review #2) chose a bounded log over an unbounded one; see the plans and commits `d293c54` and `0751661`. Counts are kept per hashed address in `intake_attempt`, pruned after 2 days. Governs INV-9 and E04-REQ-38.
