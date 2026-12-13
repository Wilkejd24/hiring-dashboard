---
id: 1
type: story
title: "Hiring manager signs in by emailed link"
parent: epic-accounts-and-permissions
covers: [E01-REQ-01, E01-REQ-02, E01-REQ-03, E01-REQ-04, E01-REQ-05, E01-REQ-06, E01-REQ-07, E01-REQ-15, E01-REQ-16]
invariants: [INV-3, INV-10, INV-11]
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
after: []
refined: false
hitl: true
risk: high
---

# Hiring manager signs in by emailed link

## Description

The hiring manager requests a sign-in link, opens it from email, lands on the staff home page of the deployed app, and signs out. This story stands up the app on Cloudflare with Neon Postgres and the platform adapters every later story uses. A person first creates the Neon, Cloudflare and Resend accounts and gives the builder their keys.

## Requirements

- **E01-REQ-07 — First admin:** WHEN the app starts with no users, the hiring dashboard shall create one admin from the configured first-admin email address.
- **E01-REQ-01 — Request a link:** WHEN a person submits the email address of an active user, the hiring dashboard shall email a one-time sign-in link to that address.
- **E01-REQ-02 — Same answer for everyone:** WHEN a person submits any email address, the hiring dashboard shall show the same confirmation message.
- **E01-REQ-03 — No link for strangers:** IF a submitted email address matches no active user, THEN the hiring dashboard shall send no email.
- **E01-REQ-04 — Link lifetime:** IF a sign-in link is reused or older than 15 minutes, THEN the hiring dashboard shall refuse it and offer a new link.
- **Signed-in landing:** WHEN a valid sign-in link is opened, the hiring dashboard shall show the staff home page with the user's name and app role.
- **Staff pages need sign-in:** IF a person without a session opens a staff page, THEN the hiring dashboard shall show the sign-in page.
- **E01-REQ-05 — Sign out:** WHEN a signed-in user signs out, the hiring dashboard shall end that user's session.
- **E01-REQ-06 — Session limit:** IF a staff session has been idle for 8 hours, THEN the hiring dashboard shall require a new sign-in.
- **E01-REQ-15 — Test data banner:** IF the launch-check setting is unset, THEN the hiring dashboard shall show a test-data banner on every staff page.
- **E01-REQ-16 — Not indexed:** The hiring dashboard shall tell search engines not to index any page.
- **Stored tokens unreadable:** The hiring dashboard shall store only a hash of each sign-in token.
- **Portable access:** The app shall reach the database and email only through the platform adapters (AD-11).
- **Deployed:** The builder shall deploy this story to a Cloudflare preview that serves over HTTPS only.

## Invariants & Boundaries

- Binding invariants: `INV-3` (Hidden from outsiders), `INV-10` (Data protected), `INV-11` (Recoverable)
- Must not change: no Google sign-in and no password fields (AD-2).
- Must not change: no applicant data, share links or applicant pages; those belong to E02 to E04.
- Must not change: no secrets in the repository; keys live only in environment settings.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-07 | Empty database, first-admin email configured | One active admin with that email | Automated test |
| E01-REQ-01 | Admin's email submitted | One email with a sign-in link sent to it | Automated test with captured email; manual on preview |
| E01-REQ-02, E01-REQ-03 | Unknown email submitted | Same confirmation text; zero emails sent | Automated test |
| E01-REQ-04 | Link opened twice; link opened at 16 minutes | Both refused with an offer of a new link | Automated test with controlled clock |
| Signed-in landing | Valid link opened | Staff home shows name and "admin" | End-to-end test; manual on preview |
| Staff pages need sign-in | Staff page opened with no session | Sign-in page | End-to-end test |
| E01-REQ-05 | Sign out, then reopen staff home | Sign-in page | End-to-end test |
| E01-REQ-06 | Session idle 8 hours | Sign-in page on next request | Automated test with controlled clock |
| E01-REQ-15 | Launch-check setting unset | Banner on every staff page | End-to-end test |
| E01-REQ-16 | Any page | `noindex` header and robots file blocking all | Automated test |
| Stored tokens unreadable | Database after a link request | No plain token stored | Automated test |
| INV-10 | Preview URL over plain HTTP; database connection | Redirect or refusal; encrypted database connection | Manual check, noted in the plan |
| INV-11 | Neon project settings | Built-in backups or restore window turned on | Manual check, noted in the plan |

Verify: On the deployed preview, the hiring manager requests a link, signs in from the email, sees the test-data banner and their name, signs out, and a second use of the same link is refused.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-accounts-and-permissions/epic-accounts-and-permissions.md, section Requirements
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-1, AD-2, AD-9, AD-11, AD-12, Consistency conventions, Stack, Structural seed and operations)
- design — docs/brand/DESIGN.md

## Notes

- Human steps, in order: create a free Neon account and project; create a Cloudflare API token for Workers, R2 and Hyperdrive; create a free Resend account and API key with the hiring manager's email as the account email; give the builder the keys through the environment's secure settings, never in chat or the repository.
- Decision: 2026-12-13 the builder chooses the auth library (Auth.js or Better Auth) here; it must run on Cloudflare Workers and allow adding Google sign-in later.
- Assumption: the first admin is the hiring manager, set by a first-admin email setting.
- Assumption: sign-in emails use Resend's test sender, which reaches only the Resend account owner; that is enough while the hiring manager is the only user.
- Extra check (high risk): before closing, the builder opens a sign-in link in a private browser window from a different device to confirm the session is not tied to the requesting browser in a way that breaks phone-to-laptop use, and records the result.
