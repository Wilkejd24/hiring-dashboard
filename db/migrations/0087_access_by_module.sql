ALTER TABLE "user" ADD COLUMN "onboarding_level" text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "receipts_level" text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "communications_level" text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_onboarding_level_allowed" CHECK ("user"."onboarding_level" in ('off', 'view', 'manage'));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_receipts_level_allowed" CHECK ("user"."receipts_level" in ('off', 'own', 'setup'));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_communications_level_allowed" CHECK ("user"."communications_level" in ('off', 'view', 'manage'));--> statement-breakpoint
-- Story 19.22: everyone, active or not, keeps exactly what their role, their switches and the two "Who can use it"
-- settings gave them. An admin has the top of a module, except one that was open to nobody.
UPDATE "user" AS u SET
	"onboarding_level" = CASE u."app_role" WHEN 'admin' THEN 'manage' WHEN 'hiring_manager' THEN 'manage' WHEN 'interviewer' THEN 'view' ELSE 'off' END,
	"receipts_level" = CASE
		WHEN u."app_role" = 'admin' AND o."receipts" IN ('admins', 'everyone') THEN 'setup'
		WHEN o."receipts" = 'everyone' THEN 'own'
		ELSE 'off' END,
	"communications_level" = CASE
		WHEN (u."app_role" = 'admin' OR u."communications_access") AND o."communications" IN ('admins', 'everyone') THEN 'manage'
		WHEN o."communications" = 'everyone' THEN 'view'
		ELSE 'off' END
FROM (SELECT
	coalesce((SELECT "open_to" FROM "receipt_settings" WHERE "id" = 1), 'nobody') AS "receipts",
	coalesce((SELECT "open_to" FROM "communication_settings" WHERE "id" = 1), 'nobody') AS "communications") AS o;
