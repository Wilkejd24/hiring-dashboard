# Runbook: backups and the restore test

Launch-check item 2 (Epic 1 retro A2, INV-11). Run it at the launch check, then once a quarter and after any Neon plan change. Record each run (date, who, snapshot name, result) in the launch-check record or the next story's plan.

The restore goes to a **new branch**; the live branch `production` is never touched. The test uses no applicant data outside Neon: you compare counts, not rows.

## Before: daily backups are on

Neon's Free plan keeps a 6-hour restore window and one manual snapshot, and has no scheduled backups ([Neon plans](https://neon.com/docs/introduction/plans)). Scheduled backups need a paid plan ([Neon backup & restore](https://neon.com/docs/guides/backup-restore)).

1. Neon console → **Billing** → change the plan to **Launch** (pay for use, no monthly minimum).
2. Project `hiring-dashboard` → **Backup & restore** → branch `production` → **Edit schedule** → **Daily**, hour **08** (UTC; 2 a.m. in Chicago), keep **14 days** → **Save**.
3. Check: the page shows the daily schedule. The next day, a scheduled snapshot is listed.

## The restore test

1. **Counts on the live branch.** SQL Editor, branch `production`, database `neondb`. Run and keep the result (a screenshot is fine):
   ```sql
   SELECT 'role' AS t, count(*) FROM role
   UNION ALL SELECT 'application', count(*) FROM application
   UNION ALL SELECT 'person', count(*) FROM person
   UNION ALL SELECT 'document', count(*) FROM document
   UNION ALL SELECT 'note', count(*) FROM note
   UNION ALL SELECT 'audit_event', count(*) FROM audit_event
   UNION ALL SELECT 'latest audit (Unix seconds)', extract(epoch FROM max(occurred_at))::bigint FROM audit_event;
   ```
2. **Restore the newest snapshot to a new branch.** **Backup & restore** → the newest snapshot → **Restore** → choose the multi-step restore, which creates a new branch, and name it `restore-test-<YYYY-MM-DD>`. Do **not** finalize: finalizing would swap it in for `production`.
   CLI equivalent: `neon snapshots restore <snapshot id> --target-branch production --name restore-test-<YYYY-MM-DD>` (no `--finalize`).
3. **Counts on the restored branch.** SQL Editor, branch `restore-test-<YYYY-MM-DD>`, database `neondb`, the same query.
4. **Pass when:** every table answers (no "relation does not exist"); each count is no higher than on `production`; and the latest audit time (Unix seconds; convert at any epoch converter, or compare the two numbers) is within a day (86,400) before the snapshot time. Counts can be lower only by what was added after the snapshot.
5. **Check the files side.** Documents live in R2, not in Neon. Pick one document row on the restored branch:
   ```sql
   SELECT storage_key FROM document WHERE removed_at IS NULL ORDER BY uploaded_at LIMIT 1;
   ```
   Cloudflare dashboard → **R2** → the app's bucket → **Objects** → search for that key: it exists. (R2 objects are not deleted by the app; a database restore still finds its files.)
6. **Clean up.** Neon → **Branches** → `restore-test-<YYYY-MM-DD>` → **Delete**. A restored branch counts toward the plan's root-branch limit.
7. **Record:** date, who, snapshot name and time, the two count tables (counts only), pass or fail.

## If a real restore is ever needed

Do the steps above to a new branch, check it, then finalize from **Backup & restore** (or `neon snapshots finalize <restored branch id>`). Finalize moves the computes to the restored branch and renames the old one `production (old)`; Hyperdrive keeps working because the host stays the same. Keep `production (old)` until the hiring manager has checked the app.
