-- Epic 8 story 8.5: welcome details on onboarding (E08-REQ-33) and the Welcome template kind.
ALTER TABLE "message_template" DROP CONSTRAINT "message_template_kind_sendable";--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "arrival_time" time(0);--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "place" text;--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "contact_user_id" uuid;--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "bring" text;--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "schedule" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "welcome_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "onboarding" ADD CONSTRAINT "onboarding_contact_user_id_user_id_fk" FOREIGN KEY ("contact_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding" ADD CONSTRAINT "onboarding_place_length" CHECK ("onboarding"."place" is null or char_length("onboarding"."place") <= 300);--> statement-breakpoint
ALTER TABLE "onboarding" ADD CONSTRAINT "onboarding_bring_length" CHECK ("onboarding"."bring" is null or char_length("onboarding"."bring") <= 1000);--> statement-breakpoint
ALTER TABLE "onboarding" ADD CONSTRAINT "onboarding_schedule_array" CHECK (jsonb_typeof("onboarding"."schedule") = 'array' and jsonb_array_length("onboarding"."schedule") <= 10);--> statement-breakpoint
ALTER TABLE "message_template" ADD CONSTRAINT "message_template_kind_sendable" CHECK ("message_template"."kind"::text in ('update', 'decision', 'welcome'));
-- The "Welcome" starter template is added by the app the first time it is needed (`ensureWelcomeTemplateTx`): a new enum value can't be used in the transaction that adds it, and the test and deploy runners apply every pending migration in one.
