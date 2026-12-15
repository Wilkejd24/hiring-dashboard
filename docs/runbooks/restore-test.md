# Runbook: backups and the restore test

Launch-check item 2 (Epic 1 retro A2, INV-11). Run the restore test once before launch (it must pass), then once a quarter and after any Neon plan change. Record each run (date, who, snapshot name, result) in the launch-check record or the next story's plan.

The restore goes to a **new branch**; the live branch `production` is never touched. The test uses no applicant data outside Neon: you compare counts, not rows.

## Weekly snapshot (the hiring manager's choice, 2026-12-14)

The hiring manager chose to stay on Neon's Free plan with **one manual snapshot each week** instead of daily backups (launch-check item 2, accepted deviation). What that means:

- Free keeps **one** manual snapshot ([Neon plans](https://neon.com/docs/introduction/plans)). A new one replaces the old one, so the furthest back you can go is the last snapshot, at most about a week.
- Between snapshots, Neon's restore window reaches back **6 hours** only (and at most 1 GB of changes). A mistake found the next day can only go back to the last weekly snapshot, losing what was added since.
- Scheduled backups need a paid plan ([Neon backup & restore](https://neon.com/docs/guides/backup-restore)); moving to the Launch plan later gives daily backups with no code change.

**Every Monday** (put a repeating reminder in your calendar):

1. Neon console → project `hiring-dashboard` → **Backup & restore** → branch `production`.
2. If last week's snapshot is listed and a new one is refused because of the Free limit, open last week's snapshot's menu → **Delete**.
3. **Create snapshot** (manual). Name it `production weekly <YYYY-MM-DD>`.
4. **Check:** the list shows exactly one snapshot, with today's date and time. If creating failed, the old one is gone and no snapshot exists: create it again before you leave the page.

## The restore test

**Without `production`'s credentials** (the way the 2026-12-15 test was run): instead of step 1, create a second new branch from `production`'s current head (e.g. `restore-test-now-<YYYY-MM-DD>`) and take its counts as the production counts. Give both test branches a temporary owner password on those branches only, query them (SQL Editor, or Neon's HTTPS driver), and delete both branches and the temporary passwords afterwards. `production` is never touched and its passwords are never used or read. A Free-plan snapshot can be restored this way: the multi-step restore was available on Free.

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
2. **Restore the snapshot to a new branch.** **Backup & restore** → the snapshot → **Restore** → choose the multi-step restore, which creates a new branch, and name it `restore-test-<YYYY-MM-DD>`. Do **not** finalize: finalizing would swap it in for `production`.
   CLI equivalent: `neon snapshots restore <snapshot id> --target-branch production --name restore-test-<YYYY-MM-DD>` (no `--finalize`).
   **If the Free plan does not offer a snapshot restore**, use Neon's instant restore instead, which also leaves `production` untouched: **Branches** → **New branch** → parent `production` → **Past data** (a time within the last 6 hours, e.g. one hour ago) → name `restore-test-<YYYY-MM-DD>` → **Create**. Write down which way you used.
3. **Counts on the restored branch.** SQL Editor, branch `restore-test-<YYYY-MM-DD>`, database `neondb`, the same query.
4. **Pass when:** every table answers (no "relation does not exist"); each count is no higher than on `production`; and the latest audit time (Unix seconds; convert at any epoch converter, or compare the two numbers) is no later than the snapshot (or chosen past) time, and within a day (86,400) before it. Counts can be lower only by what was added after the snapshot.
5. **Check the files side.** Documents live in R2, not in Neon. Pick one document row on the restored branch:
   ```sql
   SELECT storage_key FROM document WHERE removed_at IS NULL ORDER BY uploaded_at LIMIT 1;
   ```
   Cloudflare dashboard → **R2** → the app's bucket → **Objects** → search for that key: it exists. (R2 objects are not deleted by the app; a database restore still finds its files.)
6. **Clean up.** Neon → **Branches** → `restore-test-<YYYY-MM-DD>` → **Delete**. A restored branch counts toward the plan's branch limits (on Free: 3 root branches).
7. **Record:** date, who, snapshot name and time, the two count tables (counts only), pass or fail.

## If a real restore is ever needed

Do the steps above to a new branch, check it, then finalize from **Backup & restore** (or `neon snapshots finalize <restored branch id>`). Finalize moves the computes to the restored branch and renames the old one `production (old)`; Hyperdrive keeps working because the host stays the same. Keep `production (old)` until the hiring manager has checked the app.
