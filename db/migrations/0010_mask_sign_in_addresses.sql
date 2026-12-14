-- Launch check item 4 (Epic 1 retro A11). The hiring manager decided on
-- 2026-12-14 (story 6.3, Q3) to mask, once and before launch, the full
-- addresses typed at sign-in that rows from before story 1.3 still hold in
-- `audit_event.details.email` (`sign_in.refused`, reason
-- `unknown_or_inactive_email`). They take the same form new rows already use
-- (src/core/mask.ts): the local part's first character, `***`, then `@` and the
-- full domain, e.g. `j***@example.org`; text with no `@` becomes `***`.
--
-- Why this may change audit rows: it is the only planned exception to INV-9's
-- append-only rule, decided by the hiring manager so that no full typed address
-- is kept. The CI migrate job runs it as the table owner, in one transaction with
-- the other pending migrations. The append-only trigger is lifted for this
-- transaction only and is back on before it commits; if anything fails, the
-- whole transaction rolls back and the trigger was never off. Only `details.email`
-- of the matching rows changes. The app role (`hiring_app`, 0009) can neither
-- lift the trigger nor update the table. One `audit_event.redacted` event,
-- written as the system, records how many rows were masked (ids and counts only).
ALTER TABLE "audit_event" DISABLE TRIGGER "audit_event_append_only";
--> statement-breakpoint
WITH "typed" AS (
  SELECT "id", lower(regexp_replace("details"->>'email', '^\s+|\s+$', '', 'g')) AS "email"
  FROM "audit_event"
  WHERE "action" = 'sign_in.refused'
    AND "details"->>'reason' = 'unknown_or_inactive_email'
    AND jsonb_typeof("details"->'email') = 'string'
    -- skip rows already in the masked form only (`j***@domain`, or `***`)
    AND "details"->>'email' !~ '^.?\*\*\*(@[^@]*)?$'
), "masked" AS (
  UPDATE "audit_event" AS "e"
  SET "details" = jsonb_set(
    "e"."details",
    '{email}',
    to_jsonb(
      CASE
        WHEN strpos("t"."email", '@') = 0 THEN '***'
        -- the domain is what follows the last `@`, as in maskEmail
        ELSE left("t"."email", least(1, length("t"."email") - length(substring("t"."email" FROM '@([^@]*)$')) - 1))
          || '***@' || substring("t"."email" FROM '@([^@]*)$')
      END
    )
  )
  FROM "typed" AS "t"
  WHERE "e"."id" = "t"."id"
  RETURNING "e"."id"
)
INSERT INTO "audit_event" ("id", "actor_user_id", "action", "outcome", "record_type", "record_id", "details")
SELECT
  -- UUID v7 (Postgres 16 has no uuidv7()): 48-bit Unix milliseconds, then random bits, version 7.
  encode(
    set_bit(set_bit(
      overlay(uuid_send(gen_random_uuid())
        PLACING substring(int8send(floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint) FROM 3)
        FROM 1 FOR 6),
      52, 1), 53, 1),
    'hex')::uuid,
  NULL,
  'audit_event.redacted',
  'allowed',
  'audit_event',
  NULL,
  jsonb_build_object('reason', 'sign_in_address_masked', 'count', count(*), 'actor', 'system')
FROM "masked";
--> statement-breakpoint
ALTER TABLE "audit_event" ENABLE TRIGGER "audit_event_append_only";
