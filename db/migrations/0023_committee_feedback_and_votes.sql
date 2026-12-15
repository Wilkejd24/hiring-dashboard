-- Story 3.4 (E03-REQ-37..53, AD-29): committee feedback and the committee and
-- consistory votes. Adds only (README "Expand first"); the history kinds these
-- use were added by 0014_candidate_writeup (AD-30). Both tables get the app
-- role's rights from 0009's default privileges; votes are append-only for the
-- app (a correction is a new row), so UPDATE is revoked below. DELETE stays:
-- E06 purges votes with their application. Feedback keeps UPDATE (edits).
CREATE TYPE "public"."vote_body" AS ENUM('committee', 'consistory');--> statement-breakpoint
CREATE TYPE "public"."vote_outcome" AS ENUM('recommended', 'approved', 'declined');--> statement-breakpoint
CREATE TABLE "application_vote" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"body" "vote_body" NOT NULL,
	"outcome" "vote_outcome" NOT NULL,
	"decided_on" date NOT NULL,
	"note" text,
	"correction_reason" text,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_vote_outcome_for_body" CHECK (("application_vote"."body" = 'committee' and "application_vote"."outcome" in ('recommended', 'declined')) or ("application_vote"."body" = 'consistory' and "application_vote"."outcome" in ('approved', 'declined'))),
	CONSTRAINT "application_vote_note_length" CHECK ("application_vote"."note" is null or char_length("application_vote"."note") <= 2000),
	CONSTRAINT "application_vote_correction_reason_length" CHECK ("application_vote"."correction_reason" is null or char_length("application_vote"."correction_reason") between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "committee_feedback" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"received_on" date NOT NULL,
	"source" text NOT NULL,
	"body" text NOT NULL,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "committee_feedback_source_length" CHECK (char_length("committee_feedback"."source") between 1 and 120),
	CONSTRAINT "committee_feedback_body_length" CHECK (char_length("committee_feedback"."body") between 1 and 5000)
);
--> statement-breakpoint
ALTER TABLE "application_vote" ADD CONSTRAINT "application_vote_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_vote" ADD CONSTRAINT "application_vote_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "committee_feedback" ADD CONSTRAINT "committee_feedback_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "committee_feedback" ADD CONSTRAINT "committee_feedback_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "committee_feedback" ADD CONSTRAINT "committee_feedback_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "application_vote_application_body_recorded_idx" ON "application_vote" USING btree ("application_id","body","recorded_at");--> statement-breakpoint
CREATE INDEX "committee_feedback_application_id_idx" ON "committee_feedback" USING btree ("application_id");--> statement-breakpoint
REVOKE UPDATE ON "application_vote" FROM hiring_app;