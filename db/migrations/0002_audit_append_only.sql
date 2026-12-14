-- INV-9: audit events are permanent. The app has no update or delete for them,
-- and this row trigger makes the database refuse every row UPDATE and DELETE.
-- It does not stop TRUNCATE (no row triggers fire) or the table owner
-- disabling the trigger; running the app as a separate low-privilege database
-- role is a launch-check item.
CREATE OR REPLACE FUNCTION "audit_event_refuse_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_event is append-only: % is not allowed', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "audit_event_append_only"
  BEFORE UPDATE OR DELETE ON "audit_event"
  FOR EACH ROW EXECUTE FUNCTION "audit_event_refuse_change"();
