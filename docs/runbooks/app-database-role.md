# Runbook: the app's low-privilege database role

Launch-check item 1 (Epic 1 retro A1, INV-9). The app signs in to Neon as `hiring_app`, not as the table owner `neondb_owner`. `hiring_app` owns no table and can only read and add rows in `audit_event`: it cannot `UPDATE`, `DELETE`, `TRUNCATE` or `ALTER` it, so neither the app nor anyone holding its password can rewrite the access log.

## What the code does

Migration `0009_app_role` (applied by the CI `migrate` job, as the owner):

- creates the role `hiring_app` with `NOLOGIN` (no password in the repository) if it does not exist;
- grants `SELECT, INSERT, UPDATE, DELETE` on every table in `public`, then takes back `UPDATE, DELETE` on `audit_event`;
- sets default privileges, so tables added by later migrations are granted the same way.

The role is made with SQL on purpose. Neon gives roles made in its console, API or CLI membership of `neon_superuser` ([Neon: manage roles](https://neon.com/docs/manage/roles)); roles made with SQL get only what is granted.

The integration suite runs as `hiring_app` (`npm test`), so every query path the tests reach is proven to work with these grants.

## Turn it on (person steps)

Keys and passwords go into Neon and Cloudflare only, never into chat, the repository or a ticket.

1. **Check the migration ran.** Neon console → project `hiring-dashboard` → **SQL Editor**, branch `production`, database `neondb`:
   ```sql
   SELECT rolname, rolcanlogin, rolsuper, rolcreaterole FROM pg_roles WHERE rolname = 'hiring_app';
   ```
   Expect one row: `hiring_app | f | f | f`.
2. **Make a password** on your own computer: `openssl rand -base64 24`. Save it in your password manager as "Neon hiring_app".
3. **Let the role sign in.** In the same SQL Editor, paste the password between the quotes and run:
   ```sql
   ALTER ROLE hiring_app WITH LOGIN PASSWORD '<password from step 2>';
   ```
   Neon keeps the editor's query history; open **History** and delete that entry.
4. **Check the grants** (same editor):
   ```sql
   SELECT has_table_privilege('hiring_app', 'audit_event', 'INSERT')   AS can_insert,
          has_table_privilege('hiring_app', 'audit_event', 'UPDATE')   AS can_update,
          has_table_privilege('hiring_app', 'audit_event', 'DELETE')   AS can_delete,
          has_table_privilege('hiring_app', 'audit_event', 'TRUNCATE') AS can_truncate,
          (SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND tableowner = 'hiring_app') AS tables_owned;
   ```
   Expect `t | f | f | f | 0`.
5. **Point Hyperdrive at the role, and turn its query cache off.** Cloudflare dashboard → **Storage & databases** → **Hyperdrive** → `hiring-dashboard-preview` → **Settings** → edit the origin connection: user `hiring_app`, the password from step 2; leave host, port and database as they are → **Save**. On the same page set **Caching** to off (the app's permission and session reads must never be served from a cache, and applicant rows should not sit in Cloudflare's query cache).
   **If the dashboard refuses the credentials** ("Invalid database credentials"; this happened on 2026-12-15 for an unknown reason, even though Neon accepted the role's login directly): reset `hiring_app`'s password with the Neon CLI or API (the role's reset-password operation, output into a private file, never the screen), check the login works (for example over Neon's HTTPS driver: `current_user` is `hiring_app`), then update Hyperdrive through the Cloudflare API (`PATCH /accounts/<account>/hyperdrive/configs/<id>` with the origin's user and password and `caching.disabled: true`), and delete the file. Read the config back to check the user and caching.
6. **Check the app.** Sign in to the live app, open a role, a candidate profile and a document, then open **Access log**: the new `application.viewed` and `document.previewed` events are there.
7. **Tell BMad HQ** it is done; the developer confirms through the Cloudflare API that Hyperdrive's user is `hiring_app` and records it in the launch-check record.

**If step 6 fails** (errors on pages): put Hyperdrive back on `neondb_owner` (step 5 with the owner's user and password from Neon's Connect dialog), and send the Worker's log lines (Cloudflare → Workers → `hiring-dashboard-preview` → **Logs**) to the developer. Nothing is lost: the role only limits rights.

## Migrations stay on the owner

The CI `migrate` job keeps using `NEON_MIGRATE_DATABASE_URL` (the owner). Do not change that secret to `hiring_app`: migrations create tables and need the owner.
