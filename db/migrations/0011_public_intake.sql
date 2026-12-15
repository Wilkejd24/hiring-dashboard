ALTER TYPE "public"."application_history_kind" ADD VALUE 'step_sent';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE 'step_submitted';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE 'step_reopened';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE 'assessment_recorded';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE 'message_failed';--> statement-breakpoint
CREATE TABLE "intake_attempt" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"key_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "intake_attempt_kind_allowed" CHECK ("intake_attempt"."kind" in ('apply', 'link_again', 'refused'))
);
--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "public_description" text;--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "takes_applications" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "intake_attempt_kind_key_created_idx" ON "intake_attempt" USING btree ("kind","key_hash","created_at");--> statement-breakpoint
CREATE INDEX "intake_attempt_created_idx" ON "intake_attempt" USING btree ("created_at");