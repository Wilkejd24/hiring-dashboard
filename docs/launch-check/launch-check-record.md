# Launch-check record

AD-12: the app holds only test data until this check passes. The test-data banner comes off only when **every** item below says **Passed** (item 2a: its accepted deviation is met), by setting `LAUNCH_CHECK_DATE` (step P14). Story 6.3 owns this record.

- **Opened:** 2026-12-14, by the developer (story 6.3 build), with read-only evidence from the Cloudflare and Neon APIs.
- **Checked by:** the hiring manager and the developer.
- **Launch-check date:** _not set — fill in on the day every item passes._
- **Live app (Q1, 2026-12-14):** the Worker real applicants use is the one already in use: the Worker `hiring-dashboard-preview` (`hiring-dashboard-preview.<subdomain>.workers.dev`), reading Neon project `hiring-dashboard`, branch `production`, through Hyperdrive `hiring-dashboard-preview`, with files in R2 bucket `hiring-dashboard-documents-preview`.

> Note found during the check: the real CSVs and Drive ZIPs of both searches were imported into this deployment in story 2.4 (Epic 2 retrospective, "Deployed evidence"). Real applicant data is therefore already there before this check passes; the check covers that deployment.

Results: **Passed** (with evidence) · **Accepted deviation** (the hiring manager knowingly accepted less than the item asks) · **Needs person step** · **Needs decision** · **Failed**.

## Items

| # | Item | Source | Result | Assessed | Evidence |
|---|---|---|---|---|---|
| 1 | Low-privilege database role, no `TRUNCATE` or rewrite on `audit_event` | Epic 1 A1, INV-9 | **Passed** (2026-12-15) | 2026-12-15 | Code: migration `0009_app_role`; integration suite runs as `hiring_app`. Live: on 2026-12-14 Hyperdrive signs in as the owner role (`neondb_owner`), the only role on the branch. **Applied on the live database 2026-12-14** by CI run 49415374751 (push of `9b72627` to main; jobs test, migrate, deploy all succeeded): the migrate job on `neondb` (branch `production`) listed `Pending (2): 0009_app_role, 0010_mask_sign_in_addresses` and ended `After: applied (10), nothing pending`, both in one transaction. **2026-12-15:** P1 and P2 passed (role exists, sign-in on, grants `t, f, f, f, 0`, CONNECT on `neondb`, no expiry, not in `neon_superuser`). P3 done: Hyperdrive `hiring-dashboard-preview` now signs in as `hiring_app`, caching disabled. Confirmed by the developer through the Cloudflare API (read-only, 2026-12-15 02:06 UTC): origin user `hiring_app`, database `neondb`, host `ep-summer-morning-aqxo2bgz…`, port 5432, `caching.disabled: true`, modified 2026-12-15 02:05:52 UTC; the live `/sign-in` answers 200. P4 passed (hiring manager, 2026-12-15): signed in with the app on `hiring_app` through Hyperdrive, every page loaded, and the access log shows the new entries for the profile and document viewed. |
| 2a | Daily backups | Epic 1 A2, INV-11 | **Accepted deviation** (Q2): weekly manual snapshot; **needs person step** (P5) | 2026-12-14 | The hiring manager chose on 2026-12-14 to stay on Neon Free with one manual snapshot each week, knowing it does not meet "daily": Free keeps one snapshot (at most about a week back) and the restore window is 6 hours. Runbook: `docs/runbooks/restore-test.md`, "Weekly snapshot". Passes when a snapshot no older than 7 days exists. Read 2026-12-14: Neon org on the **Free** plan; restore window 21,600 s (6 h); one manual snapshot (`production at 2026-12-14 11:16:46 UTC`); scheduled backups exist only on paid plans. |
| 2b | Tested restore | Epic 1 A2, INV-11 | **Needs person step** (P6) | 2026-12-14 | Not yet run; no restore has been tested on this project. Runbook: `docs/runbooks/restore-test.md`. Result goes in "Restore test result" below. |
| 2c | Neon accepts TLS only | Epic 1 A2, INV-10 | **Needs person step** (P7) to observe; documented by Neon | 2026-12-14 | Neon: "Neon rejects connections that do not use SSL/TLS" ([connect securely](https://neon.com/docs/connect/connect-securely), updated 2026-12-10). The app's migration runner forces `sslmode=verify-full` (README, "Database migrations"); Hyperdrive connects with TLS. |
| 3 | Old `hiring-dashboard` Worker removed | Epic 1 A3 | **Needs person step** (P8) | 2026-12-14 | 2026-12-14: Worker `hiring-dashboard` exists (created 2026-12-14 11:21 UTC), no bindings, no schedule, `fetch` only; its code is Cloudflare's "Welcome to Cloudflare Workers" template. Not this app. |
| 4 | Erasure rule for older sign-in address rows | Epic 1 A11 | **Decided** (Q3, 2026-12-14: mask once before launch); migration applied 2026-12-14 (run 49415374751); **passes** when the access log shows its entry (P9) | 2026-12-14 | Rule: older rows are masked once to `j***@domain`, with one access-log entry giving the count; afterwards no full typed address is kept, so no erasure process is needed for them. Rows before story 1.3 hold the full typed address in `audit_event.details` for `sign_in.refused` (reason `unknown_or_inactive_email`); newer rows are masked. **Applied on the live database 2026-12-14** by CI run 49415374751 (push of `9b72627` to main; jobs test, migrate, deploy all succeeded): the migrate job on `neondb` (branch `production`) listed `Pending (2): 0009_app_role, 0010_mask_sign_in_addresses` and ended `After: applied (10), nothing pending`, both in one transaction. |
| 5 | Google Vision data terms | AD-19 | **Passed** (2026-12-14): the hiring manager has read and accepts the terms (Q4, relayed by BMad HQ) | 2026-12-14 | Google: online requests are "processed in memory and not persisted to disk"; Google "does not use the content you send to train and improve" Vision, nor "for any purpose except to provide you with the Vision API service" ([Vision data usage](https://docs.cloud.google.com/vision/docs/data-usage), read 2026-12-14). The app sends only scanned PDF pages (README, "Text extraction"). `GOOGLE_VISION_API_KEY` is set on `hiring-dashboard-preview`. |
| 6 | R2 and Neon encryption at rest | INV-10 | **Passed** (2026-12-14, documentary) | 2026-12-14 | R2: "Objects are encrypted using AES-256 … GCM" covering "All objects stored in R2, including their metadata" ([R2 data security](https://developers.cloudflare.com/r2/reference/data-security/)). Neon: "All customer and sensitive data is encrypted using AES-256 encryption at rest" ([Neon security overview](https://neon.com/docs/security/security-overview), updated 2026-12-11). Both are provider-managed and always on; there is no setting to check. |
| 7 | Text-sweep cron on the Worker real applicants use | Epic 2 retro F-R3 | **Passed** (2026-12-14; Q1 = A) | 2026-12-14 | `hiring-dashboard-preview` schedules: `*/15 * * * *` (created 2026-12-14 20:13 UTC). Code: `wrangler.jsonc` now also gives the production config the same cron. |
| 8 | Real ZIP near the 50 MB import limit | Story 2.4 review #3 | **Needs person step** (P12) | 2026-12-14 | Not yet run. The import limit is 50 MB and 200 files (README, "Import of hires under way"); the real imports in story 2.4 were smaller. Result goes in "Near-limit ZIP result" below. |
| 9 | Log lines carry no applicant data | Deferred from story 6.4, AD-15 | **Passed** (2026-12-15): #29 merged as `9b72627` (CI run 49415374751) and the log-guard follow-up #30 merged as `94b7dba` (CI run 49420267687); both runs succeeded | 2026-12-15 | Every error the app logs itself writes only the error's kind and Postgres code (`src/core/log.ts`, `errorFields`); a test fails an import's save with a database error holding a name and email and checks neither is logged; a source-scan test stops new raw-error logs. Errors Next.js logs itself (a page that re-throws) go through the log guard, installed by `worker.ts` on Cloudflare and by `instrumentation.ts` under `next start`: any error in a log line becomes its kind, code and digest, and query text left in a string is cut. An e2e test opens a role page with a search term and an email address as its id, sees the error logged (Postgres code 22P02), and checks neither the term nor the address is in the server's log. No residual gap. |

Other read-only observations (2026-12-14):

- Hyperdrive `hiring-dashboard-preview` has query caching **on**. P3 turns it off, so permission and session reads are never served stale and applicant rows do not sit in a cache.
- R2 bucket `hiring-dashboard-documents-preview`: public `r2.dev` URL off, no custom domain (private, as AD-6 requires).
- Neon project: Postgres 18, region `aws-us-east-1`, no IP allow list (`allowed_ips` empty). Access is by password over TLS only. An IP allow list needs a paid plan and would block GitHub Actions' changing IPs, so it is not part of this check.

## Decisions for the hiring manager

| Q | Question | Recommended | Answer (date) |
|---|---|---|---|
| Q1 | Which app do real applicants use? | A: the one in use (`hiring-dashboard-preview`) | A, 2026-12-14 |
| Q2 | Daily backups | A: Neon Launch plan, daily backup kept 14 days | B, 2026-12-14: stay Free, one manual snapshot each week; deviation knowingly accepted; restore test must still pass once |
| Q3 | Older sign-in address rows | A: mask them once now, with an access-log entry | A, 2026-12-14 |
| Q4 | Google Vision terms | A: read and accepted (date) | A, read and accepted 2026-12-14 |
| Q5 | What the banner removal looks like | A: set the date; banner disappears; nothing replaces it | A, 2026-12-14 |

## Person-step checklist

Do these in order after the story 6.3 PR is merged and its CI run (tests, migrate, deploy) is green. Passwords and keys go only into Neon and Cloudflare, never into chat, the repository or this file. After each step, write the date and "done" in the last column and tell BMad HQ.

| Step | What to do | How to check it | Done |
|---|---|---|---|
| P1 | **Check the app role exists.** Neon → project `hiring-dashboard` → SQL Editor, branch `production`, database `neondb`: `SELECT rolname, rolcanlogin FROM pg_roles WHERE rolname = 'hiring_app';` | One row, `rolcanlogin` = `f` | 2026-12-15 done: one row, `rolcanlogin` = `f` before the password was set |
| P2 | **Give the role a password.** On your computer: `openssl rand -base64 24`; save it as "Neon hiring_app". In the SQL Editor: `ALTER ROLE hiring_app WITH LOGIN PASSWORD '<that password>';` Then delete that entry from the editor's **History**. | Runbook `docs/runbooks/app-database-role.md` step 4 query answers `t, f, f, f, 0` | 2026-12-15 done: grants check `t, f, f, f, 0`; also `rolcanlogin` t, CONNECT on `neondb` t, no `rolvaliduntil`, not a member of `neon_superuser` |
| P3 | **Point Hyperdrive at `hiring_app` and turn caching off.** Cloudflare → Storage & databases → Hyperdrive → `hiring-dashboard-preview` → Settings: origin user `hiring_app`, the new password; Caching off; Save. | The developer reads Hyperdrive's user through the API: `hiring_app`, caching disabled | 2026-12-15 done, by the API route (see note below); confirmed read-only by the developer: user `hiring_app`, caching disabled |
| P4 | **Check the app works as `hiring_app`.** Sign in, open a role, a profile and a document, then the Access log. | The new view events are listed. If pages error: put Hyperdrive back on the owner (runbook, "If step 6 fails") | 2026-12-15 done (hiring manager): every page loaded; the access log shows the profile and document views |
| P5 | **Weekly snapshot.** Neon → project `hiring-dashboard` → Backup & restore → branch `production` → delete last week's snapshot if the Free limit refuses a new one → **Create snapshot**, named `production weekly <YYYY-MM-DD>`. Add a repeating Monday reminder to your calendar. | Exactly one snapshot, dated today (runbook "Weekly snapshot") | |
| P6 | **Restore test (must pass once before launch).** Follow `docs/runbooks/restore-test.md`: restore the snapshot from P5 to a new branch (or, if Free does not offer that, make a new branch from `production`'s past data), compare counts, check one file in R2, delete the branch. `production` is never changed. | Counts recorded below; pass rule in the runbook | |
| P7 | **TLS-only check.** In a terminal: `psql "<direct connection string from Neon Connect, with sslmode=require changed to sslmode=disable>" -c 'select 1'` (needs `psql`; skip if you have none and say so). | Refused with "connection is insecure (try using `sslmode=require`)" | |
| P8 | **Delete the old Worker.** Cloudflare → Workers & Pages → **`hiring-dashboard`** (not `hiring-dashboard-preview`) → Settings → Delete. | Workers & Pages lists no `hiring-dashboard`; the app still opens | |
| P9 | **Check the masking ran.** Nothing to do: the story 6.3 PR's migration masks the older rows when CI applies it. Open the live app's **Access log**. | An entry "audit_event.redacted" by System, with the number of rows masked | |
| P10 | **Vision terms** — done: accepted 2026-12-14 (Q4). | — | 2026-12-14 |
| P11 | **Cron** — done (Q1 = A): `hiring-dashboard-preview` already runs the sweep every 15 minutes. | — | 2026-12-14 |
| P12 | **Near-limit ZIP.** Build a ZIP of 45-50 MB from real-world files that are **not** applicant documents (for example church PDFs and scanned pages), named after the people in a made-up CSV (e.g. "Test Person One resume.pdf"). Open a role named "Launch check ZIP test", import the CSV and ZIP, then close the role. | The import finishes; each file is attached or listed with a cause; record the ZIP's size and the counts | |
| P13 | **Every item Passed?** The developer updates this record from steps P1-P12. | All rows in "Items" say Passed | |
| P14 | **Take the banner off.** Cloudflare → Workers & Pages → the live Worker → Settings → Variables and Secrets → Add → Type **Text**, name `LAUNCH_CHECK_DATE`, value the date in `YYYY-MM-DD` form (e.g. `2026-12-20`) → Deploy. | Reload any staff page: no yellow "Test data only" banner. Write the date at the top of this record | |

**P3 note (2026-12-15).** The Cloudflare dashboard refused `hiring_app` twice with "Invalid database credentials", also after a password reset in the Neon console; the root cause is unknown (Neon accepted the role's login directly, so it was not the grants or the role). With the hiring manager's approval, BMad HQ then reset the password with the Neon CLI into a private file, confirmed the login over Neon's HTTPS driver (`current_user` `hiring_app`; `INSERT` on `audit_event` t, `UPDATE` f), switched Hyperdrive to `hiring_app` with caching disabled through the Cloudflare API, and deleted the file. The password exists only in Neon and Hyperdrive; nobody saw it. After the switch the live app answered `/sign-in` 200 and `/api/auth/get-session` 200. The runbook's step 5 now describes this route.

## Restore test result

| Date | Who | Snapshot | Production counts | Restored counts | File in R2 | Result |
|---|---|---|---|---|---|---|
| | | | | | | |

## Near-limit ZIP result

| Date | ZIP size | Rows | Files attached | Files skipped (cause) | Result |
|---|---|---|---|---|---|
| | | | | | |
