-- Phones and emails become one shape. Data only: no table or column changes.
-- A phone that is a 10-digit US number (or 1 plus 10 digits) becomes E.164 (+15551234567); anything else stays as it was.
UPDATE "person"
SET "phone" = CASE
  WHEN length(regexp_replace("phone", '\D', '', 'g')) = 10 THEN '+1' || regexp_replace("phone", '\D', '', 'g')
  ELSE '+' || regexp_replace("phone", '\D', '', 'g')
END
WHERE "phone" IS NOT NULL
  AND "phone" <> CASE
    WHEN length(regexp_replace("phone", '\D', '', 'g')) = 10 THEN '+1' || regexp_replace("phone", '\D', '', 'g')
    ELSE '+' || regexp_replace("phone", '\D', '', 'g')
  END
  AND (length(regexp_replace("phone", '\D', '', 'g')) = 10
    OR (length(regexp_replace("phone", '\D', '', 'g')) = 11 AND regexp_replace("phone", '\D', '', 'g') LIKE '1%'));
--> statement-breakpoint
UPDATE "application"
SET "contact_phone" = CASE
  WHEN length(regexp_replace("contact_phone", '\D', '', 'g')) = 10 THEN '+1' || regexp_replace("contact_phone", '\D', '', 'g')
  ELSE '+' || regexp_replace("contact_phone", '\D', '', 'g')
END
WHERE "contact_phone" IS NOT NULL
  AND "contact_phone" <> CASE
    WHEN length(regexp_replace("contact_phone", '\D', '', 'g')) = 10 THEN '+1' || regexp_replace("contact_phone", '\D', '', 'g')
    ELSE '+' || regexp_replace("contact_phone", '\D', '', 'g')
  END
  AND (length(regexp_replace("contact_phone", '\D', '', 'g')) = 10
    OR (length(regexp_replace("contact_phone", '\D', '', 'g')) = 11 AND regexp_replace("contact_phone", '\D', '', 'g') LIKE '1%'));
--> statement-breakpoint
-- A phone interview's place is the number to call.
UPDATE "interview"
SET "place" = CASE
  WHEN length(regexp_replace("place", '\D', '', 'g')) = 10 THEN '+1' || regexp_replace("place", '\D', '', 'g')
  ELSE '+' || regexp_replace("place", '\D', '', 'g')
END
WHERE "place_kind" = 'phone' AND "place" IS NOT NULL
  AND "place" ~ '^[\s+()0-9.-]+$'
  AND (length(regexp_replace("place", '\D', '', 'g')) = 10
    OR (length(regexp_replace("place", '\D', '', 'g')) = 11 AND regexp_replace("place", '\D', '', 'g') LIKE '1%'))
  AND "place" <> CASE
    WHEN length(regexp_replace("place", '\D', '', 'g')) = 10 THEN '+1' || regexp_replace("place", '\D', '', 'g')
    ELSE '+' || regexp_replace("place", '\D', '', 'g')
  END;
--> statement-breakpoint
-- Emails: trimmed and lowercased, only where no other row would then share the address.
UPDATE "person" p
SET "email" = lower(btrim(p."email"))
WHERE p."email" IS NOT NULL
  AND p."email" <> lower(btrim(p."email"))
  AND NOT EXISTS (
    SELECT 1 FROM "person" o WHERE o."id" <> p."id" AND o."email" IS NOT NULL AND lower(btrim(o."email")) = lower(btrim(p."email"))
  );
--> statement-breakpoint
UPDATE "user" u
SET "email" = lower(btrim(u."email"))
WHERE u."email" <> lower(btrim(u."email"))
  AND NOT EXISTS (
    SELECT 1 FROM "user" o WHERE o."id" <> u."id" AND lower(btrim(o."email")) = lower(btrim(u."email"))
  );
