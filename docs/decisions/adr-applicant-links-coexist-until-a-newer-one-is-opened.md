# Applicant personal links coexist; opening a link ends the older ones

**Context.** Each application has a personal link to the applicant's own page (E04-REQ-17..19, AD-E4-2). Story 4.2 first ended the live link whenever a new one was sent ("Email me my link again", a repeat application). Its review found that anyone who knows an applicant's email address could then keep cutting the applicant off, and a failed email left the applicant with no working link.

**Decision.** Issuing a link never ends another link. Several unopened links of one application may exist together. When the applicant opens a link, the app ends the links of that application that were issued before it. Opening an older link never ends a newer one. A link also stops 30 days after the application's decision.

**Why.** The hiring manager chose this on 2026-12-15, after PR #47 (story 4.2 plan, review #1 and Implementation Notes; commit `637297b`). Forwarded old links still stop once the applicant uses the newest link. Governs E04-REQ-17, E04-REQ-18, E04-REQ-19 and INV-8. The Epic 4 retrospective (F-R2) found that the first build ended newer links too; story 4.6 corrects that.
