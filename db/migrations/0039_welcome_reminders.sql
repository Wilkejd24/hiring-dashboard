-- Epic 8 story 8.7: the reminder kind, and the two reminder columns on onboarding (AD-E8-6). The "Welcome reminder" starter template is added by the app when first needed (`ensureWelcomeTemplateTx`).
ALTER TYPE "public"."message_kind" ADD VALUE 'welcome_reminder';--> statement-breakpoint
ALTER TABLE "message_template" DROP CONSTRAINT "message_template_kind_sendable";--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "reminder_7_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "reminder_2_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "message_template" ADD CONSTRAINT "message_template_kind_sendable" CHECK ("message_template"."kind"::text in ('update', 'decision', 'welcome', 'welcome_reminder'));