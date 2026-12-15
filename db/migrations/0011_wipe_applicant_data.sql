-- One-time wipe before real use (hiring manager's decision, 2026-12-15, relayed
-- by BMad HQ): remove every role, candidate, document, note and history row,
-- and the access log, so the app starts fresh. Staff sign-in stays: "user",
-- "account", "session" and "verification" are not touched, so everyone keeps
-- their account and app role.
--
-- Way back: the Neon snapshot "production week 2026-12-15" (taken before this
-- ran) is kept until the next weekly snapshot replaces it.
-- Document files in R2 are deleted separately (they are not in the database).
--
-- No kept table references a wiped one, so one TRUNCATE covers them all without
-- CASCADE. TRUNCATE fires no row triggers, so audit_event's append-only trigger
-- is not involved; only the table owner (the CI migrate job) can run this; the
-- app role hiring_app cannot TRUNCATE. On a new, empty database this does nothing
-- harmful: the counts are zero.
--
-- One "data.wiped" event is written afterwards as the first entry of the fresh
-- access log, with the row counts that were removed (counts only).
DO $$
DECLARE
  counts jsonb;
BEGIN
  SELECT jsonb_build_object(
    'role', (SELECT count(*) FROM "role"),
    'role_setup_version', (SELECT count(*) FROM "role_setup_version"),
    'person', (SELECT count(*) FROM "person"),
    'application', (SELECT count(*) FROM "application"),
    'application_history', (SELECT count(*) FROM "application_history"),
    'application_document', (SELECT count(*) FROM "application_document"),
    'document', (SELECT count(*) FROM "document"),
    'document_text', (SELECT count(*) FROM "document_text"),
    'note', (SELECT count(*) FROM "note"),
    'audit_event', (SELECT count(*) FROM "audit_event")
  ) INTO counts;

  TRUNCATE TABLE
    "document_text", "application_document", "application_history", "note",
    "application", "document", "person", "role_setup_version", "role",
    "audit_event";

  INSERT INTO "audit_event" ("id", "actor_user_id", "action", "outcome", "record_type", "record_id", "details")
  VALUES (
    -- UUID v7, as in 0010 (Postgres 16 has no uuidv7()).
    encode(
      set_bit(set_bit(
        overlay(uuid_send(gen_random_uuid())
          PLACING substring(int8send(floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint) FROM 3)
          FROM 1 FOR 6),
        52, 1), 53, 1),
      'hex')::uuid,
    NULL,
    'data.wiped',
    'allowed',
    'database',
    NULL,
    jsonb_build_object('reason', 'fresh_start_before_launch', 'removed', counts, 'actor', 'system')
  );
END
$$;
