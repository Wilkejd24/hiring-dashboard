---
topic: BambooHR product structure (public help centre)
type: competitive
decision: What an in-house church hiring dashboard (and possible broader HR tool) should borrow from BambooHR, and what not to build
preset: standard
created: 2026-12-15T20:06
---

- (decision) Headless plan: competitive teardown of one named product (BambooHR) from its public help centre only. Topology: straightforward, single researcher (lead) — no web-search fan-out, primary source is the vendor's own docs. Dimensions: (1) module/navigation map, (2) objects and relationships, (3) access levels, (4) Hiring/ATS deep-dive, (5) Onboarding/offboarding deep-dive, (6) comparison with our ATS, (7) recommendations. Pricing, trajectory and customer voice pruned (not needed for the build decision; prior ATS research covers pricing).
- (decision) Output folder set by the requester: _bmad-output/research-bamboohr-structure/ (overrides the configured initiative path).
- (source) Guest visitors see only public articles: the sitemap lists 594; admin-only articles (most ATS setup detail) are behind sign-in and were not read. Gaps are reported as gaps.
- (source) Project docs (PRD, epics, UX review) shape the comparison and recommendations only; no claim about BambooHR rests on them.
- (source) help.bamboohr.com topic catalogue (199 topics) and public sitemap (594 articles), accessed 2026-12-15 via Playwright/curl at ~1 request per 2-10 s.
- (decision) Raw article text is kept in the session scratchpad only, not committed: the brief forbids copying large chunks of BambooHR text. Digests paraphrase and cite article URLs.
- (source) Hiring/ATS: 37 public articles (digest hiring-ats-r1-1.md, subagent).
- (source) Onboarding/documents/e-sign: 29 public articles (digest onboarding-r1-1.md, subagent).
- (source) Platform: 33 public articles (digest platform-r1-1.md, lead).
- (source) Catalogue: 199 topics, 592 unique public articles vs 594 in sitemap (digest catalogue-r1-1.md).
- (assumption) Correction to an earlier line logged as source: guest visitors see only public articles; admin-only setup detail (access-level builder, status defaults, placeholder lists) was not read. Also an assumption, not a source: project docs shape the comparison only.
- (event) Spot-check: up to 15 extra pipeline steps, up to 20 automated emails, Hire greyed out for existing employee, packet not sent if hire date >14 days past - all confirmed in raw captures. 'Comments do not carry over at hire' is NOT stated (only attachments move); downgraded to unverified.
- (claim) ref=[13] status=verified class=feature pub=2026-12 — Job opening setup is a stepped wizard; up to 15 extra pipeline steps from a company-wide status list; up to 20 status-triggered automated emails per job.
- (claim) ref=[18] status=verified class=feature pub=2026-12 — Hire opens Add New Employee pre-filled from the application, with a close-the-opening checkbox; Hire disabled for existing employees.
- (claim) ref=[19] status=unverified class=feature pub=2026-12 — Candidate comments stay on the candidate profile after hire (only attachments documented as moving).
- (claim) ref=[3] status=verified class=feature pub=2026-12 — Hiring access is per job: Hiring Lead edits all candidates for their job only; shared users see resumes only unless granted more.
- (claim) ref=[42] status=verified class=feature pub=2026-12 — New Hire Packet sends now if hire date today/future, next day if past, never if >14 days past.
- (claim) ref=[9] status=verified class=pricing pub=2026-12 — ATS and onboarding in all three packages; job opening caps 5 (footnoted) / 25 / 30.
- (claim) ref=[22] status=verified class=feature pub=2026-12 — Candidate emails show delivery states and can be scheduled into 9am/1pm/5pm slots.
- (event) Citation check: mechanical pass clean (0 dangling, 0 orphaned). Semantic pass done by the lead as spot-checks against raw captures (normal validation), not by a fresh subagent; one claim downgraded (comments at hire) and one reworded ([57] scope).
- (assumption) Headless: no HTML briefing rendered (output_format=auto). The doc_standards bmad-review pass was replaced by a self-review for structure and plain language, to keep the run within budget.
