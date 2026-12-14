-- INV-9, AD-12 launch check: the role the app signs in as. It owns nothing, so
-- it cannot TRUNCATE audit_event, disable its append-only trigger, or change
-- the schema; on audit_event it may only read and add rows.
-- NOLOGIN keeps any password out of the repo: a person turns on sign-in with
-- `ALTER ROLE hiring_app WITH LOGIN PASSWORD '…'` (docs/runbooks/app-database-role.md).
-- Expand first: the owner role keeps every right, so a Worker still signing in
-- as the owner keeps working.
-- Roles are cluster-wide: create it only when missing (another database on the
-- same cluster, or the test setup, may have made it). Running this needs
-- CREATEROLE the first time (README "Local development").
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'hiring_app') THEN
    CREATE ROLE hiring_app NOLOGIN;
  END IF;
END
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO hiring_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hiring_app;
--> statement-breakpoint
REVOKE UPDATE, DELETE ON "audit_event" FROM hiring_app;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hiring_app;
--> statement-breakpoint
-- Tables and sequences later migrations create (as the role that runs
-- migrations) get the same rights. A new table that must be append-only
-- revokes UPDATE, DELETE in its own migration.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hiring_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO hiring_app;
