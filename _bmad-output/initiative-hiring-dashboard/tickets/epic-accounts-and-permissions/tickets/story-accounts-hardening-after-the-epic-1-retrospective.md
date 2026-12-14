---
id: 3
type: story
title: "Accounts hardening after the Epic 1 retrospective"
parent: epic-accounts-and-permissions
covers: [E01-REQ-06, E01-REQ-09, E01-REQ-11, E01-REQ-13, E01-REQ-17]
invariants: [INV-1, INV-9, INV-10]
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-accounts-and-permissions/epic-accounts-and-permissions-retrospective.md]
after: [2]
refined: true
hitl: false
risk: high
---

# Accounts hardening after the Epic 1 retrospective

## Description

Close the gaps the Epic 1 retrospective found in the permission gate, sign-in and audit records (action items A4, A5, A6, A8, A9, A10, A11 and A12), so Epic 2 copies a gate with no side door. The must-have is A4: no signed-in user can change a user record outside the data access layer.

## Requirements

- **E01-REQ-11 — No side door (A4):** The auth route shall answer only the sign-in, link-check, session and sign-out requests the app uses.
- **Other auth requests refused (A4):** IF a request reaches any other auth path, THEN the auth route shall answer 403 and change nothing.
- **Self-rename refused (A4):** IF a signed-in user posts a new name to the auth update-user path, THEN the hiring dashboard shall answer 403 and keep the name unchanged.
- **E01-REQ-11 — Fresh role at the gate (A6):** WHEN the data access layer runs a change, it shall re-check the actor's current role and active flag in that transaction.
- **Demoted mid-request (A6):** IF the actor lost the permission or was deactivated, THEN the data access layer shall refuse the change and record it.
- **E01-REQ-09 — Links die with deactivation (A8):** WHEN an admin deactivates a user, the hiring dashboard shall invalidate that user's unused sign-in links.
- **No session after deactivation (A8):** IF a deactivation commits during that user's sign-in, THEN the hiring dashboard shall leave that user with no working session.
- **E01-REQ-13 — First admin recorded (A9):** WHEN the hiring dashboard creates the first admin, it shall record a user.created audit event for that user.
- **E01-REQ-17 — Deactivated sign-in attempt recorded (A9):** IF a deactivated user requests a sign-in link, THEN the hiring dashboard shall record the refusal against that user's id.
- **Deactivate needs a clear answer (A10):** IF a deactivate or reactivate request has no valid active value, THEN the hiring dashboard shall refuse it.
- **E01-REQ-06 — Session slides on navigation (A10):** WHEN a signed-in user moves between staff pages, the staff layout shall call the session refresh.
- **Tests before deploy (A5):** WHEN code is pushed to main, the deploy workflow shall run the test suite against Postgres before the preview deploy.
- **Failing tests stop deploy (A5):** IF the automated test suite fails, THEN the deploy workflow shall not deploy the preview.
- **Masked sign-in addresses (A11):** WHEN the hiring dashboard records an address typed at sign-in, it shall store only the masked form.
- **Mask form (A11):** The masked form shall be the local part's first character, then `***`, then `@` and the full domain.
- **Main-only preview (A12):** IF someone starts a preview deploy by hand from a branch other than main, THEN the deploy workflow shall stop before deploying.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-9` (Every access recorded), `INV-10` (Data protected)
- Must not change: the sign-in flow, link lifetime, session limit, banner and noindex behavior from story 1.1.
- Must not change: the permission table, the audit event names in use, and the `withAccess` call signature Epic 2 copies.
- Must not change: CI does not migrate or deploy to the live Neon database; migrations stay a hand step until the hiring manager decides otherwise.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| A4 self-rename | Signed-in interviewer POSTs `{name}` to the auth update-user path | 403; name unchanged; no audit row | Integration test |
| A4 other paths | Signed-in user calls other user-mutating auth paths (change email, delete user, list or revoke sessions) | 403 each | Integration test |
| A4 still works | Request a link, open it, get session, sign out | Unchanged behavior | Existing integration and e2e tests pass |
| A6 demoted | Admin demoted after the request reads their role, before the change runs | Change refused; refused event; target unchanged | Integration test through the real session path |
| A6 deactivated | Admin deactivated in the same window | Change refused; refused event | Integration test |
| A8 links | Link sent, user deactivated, reactivated, old link opened | Link refused | Integration test |
| A8 race | Session creation runs while deactivation commits | No usable session remains | Integration test |
| A9 first admin | Empty database, first link request | One user.created event on the new admin | Integration test |
| A9 deactivated attempt | Deactivated user requests a link | sign_in.refused with that user's id; no email | Integration test |
| A10 REQ-09 path | Demoted admin's next request built through the session-to-actor path | Refused | Integration test |
| A10 worker | `http:` request to the Worker entry | 308 to https; app not called | Unit test of the Worker entry |
| A10 active value | Deactivate form with missing or odd active value | Refused; user unchanged | Integration test |
| A10 keep-alive | Client navigation between staff pages | Session refresh request on each navigation | E2E test |
| A11 mask | Unknown address `Jane.Doe@Example.org` requests a link | `sign_in.refused` details hold `j***@example.org`, never the full address | Integration test |
| A12 guard | `workflow_dispatch` on a non-main branch | Deploy job skipped or failed before the deploy step | Read the workflow |
| A5 CI | Workflow file | `npm test` with a Postgres service runs before `deploy:preview`; no migrate step against Neon | Read the workflow; CI run on main after merge |

Verify: On the deployed preview after merge, a signed-in interviewer's POST to the auth update-user path returns 403 and their name is unchanged; the GitHub Actions run on main shows the test step passing before the deploy step.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-accounts-and-permissions/epic-accounts-and-permissions.md, section Requirements
- retrospective — _bmad-output/initiative-hiring-dashboard/tickets/epic-accounts-and-permissions/epic-accounts-and-permissions-retrospective.md, sections Findings (F-R1, F-R2, F-R3, F-R5, F-R6, F-R7, F-R8) and Action items (A4, A5, A6, A8, A9, A10)
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-2, AD-4, Consistency conventions)

## Notes

- Decision: 2026-12-14 BMad HQ (for the hiring manager) asked for one hardening story covering A4, A5, A6, A8, A9 and A10, ready before Epic 2 story 2.1 merges. A1-A3 (launch check) and A7 stay out.
- Decision: 2026-12-14 the hiring manager decided A11 (mask typed sign-in addresses in new audit rows; existing rows are not rewritten) and A12 (hand-started preview deploys only from main), relayed by BMad HQ; both added to this story.
- Decision: 2026-12-14 placed as story 1.3 in Epic 1, and Epic 1 reopened to in-progress, because every item fixes an E01 requirement or invariant and `tickets.py` has no separate hardening container. Epic 1 closes again when this story is done.
- Decision: 2026-12-14 A5 runs the integration suite (`npm test`) in CI against a throwaway Postgres service. Applying migrations to Neon from CI is not in scope; ask BMad HQ first.
- Decision: 2026-12-14 the allow-list approach is chosen for A4 (deny every auth path except those the app calls), so a Better Auth upgrade that adds endpoints stays closed by default.
- Assumption: the e2e suite stays a hand step in this story ("if practical" in A5); adding it to CI needs a browser and app build in the workflow. Record the choice in the plan.
- High-risk extra check: run the retro's F-R1 probe (interviewer POST to update-user) against the built app, not only through the handler, and record the result in the plan.
