-- Story 3.1 (AD-29, AD-30): the candidate writeup table, and every Epic 3 history
-- kind at once. Adds only (README "Expand first"). The new enum values are not
-- used anywhere in this migration: CI applies pending migrations in one
-- transaction, where a value added by ADD VALUE cannot be used yet.
ALTER TYPE "public"."application_history_kind" ADD VALUE IF NOT EXISTS 'writeup_updated';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE IF NOT EXISTS 'writeup_drafted_ai';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE IF NOT EXISTS 'shared';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE IF NOT EXISTS 'unshared';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE IF NOT EXISTS 'committee_feedback_added';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE IF NOT EXISTS 'vote_recorded';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE IF NOT EXISTS 'vote_corrected';--> statement-breakpoint
CREATE TABLE "candidate_writeup" (
	"application_id" uuid PRIMARY KEY NOT NULL,
	"summary" text NOT NULL,
	"strengths" text NOT NULL,
	"concerns" text NOT NULL,
	"questions" text NOT NULL,
	"version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "candidate_writeup_version_positive" CHECK ("candidate_writeup"."version" >= 1),
	CONSTRAINT "candidate_writeup_summary_length" CHECK (char_length("candidate_writeup"."summary") <= 10000),
	CONSTRAINT "candidate_writeup_strengths_length" CHECK (char_length("candidate_writeup"."strengths") <= 10000),
	CONSTRAINT "candidate_writeup_concerns_length" CHECK (char_length("candidate_writeup"."concerns") <= 10000),
	CONSTRAINT "candidate_writeup_questions_length" CHECK (char_length("candidate_writeup"."questions") <= 10000)
);
--> statement-breakpoint
ALTER TABLE "candidate_writeup" ADD CONSTRAINT "candidate_writeup_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_writeup" ADD CONSTRAINT "candidate_writeup_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;