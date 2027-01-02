ALTER TYPE "public"."application_history_kind" ADD VALUE 'no_message';--> statement-breakpoint
ALTER TABLE "message" DROP CONSTRAINT "message_cancel_reason_allowed";--> statement-breakpoint
ALTER TABLE "message" DROP CONSTRAINT "message_held_reason_allowed";--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "no_message_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "no_message_by" uuid;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_no_message_by_user_id_fk" FOREIGN KEY ("no_message_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_no_message_at_with_by" CHECK (("application"."no_message_at" is null) = ("application"."no_message_by" is null));--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_cancel_reason_allowed" CHECK ("message"."cancel_reason" is null or "message"."cancel_reason" in ('sender', 'archived', 'no_decision', 'decision_changed', 'file_removed', 'no_message_chosen'));--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_held_reason_allowed" CHECK ("message"."held_reason" is null or "message"."held_reason" in ('archived', 'no_decision', 'decision_changed', 'outcome_changed', 'already_told', 'address_changed', 'file_removed', 'no_message_chosen'));