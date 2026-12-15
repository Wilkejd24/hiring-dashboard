CREATE TABLE "application_form_answer" (
	"application_id" uuid PRIMARY KEY NOT NULL,
	"content" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "candidate_step" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"step_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"sent_by" uuid,
	"completed_at" timestamp with time zone,
	CONSTRAINT "candidate_step_application_step_unique" UNIQUE("application_id","step_id"),
	CONSTRAINT "candidate_step_kind_allowed" CHECK ("candidate_step"."kind" in ('questionnaire', 'intro_video', 'assessments')),
	CONSTRAINT "candidate_step_status_allowed" CHECK ("candidate_step"."status" in ('sent', 'completed')),
	CONSTRAINT "candidate_step_completed_at_when_completed" CHECK (("candidate_step"."status" = 'completed') = ("candidate_step"."completed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "step_submission" (
	"id" uuid PRIMARY KEY NOT NULL,
	"candidate_step_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"content" jsonb NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"superseded_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "application_form_answer" ADD CONSTRAINT "application_form_answer_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_step" ADD CONSTRAINT "candidate_step_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_step" ADD CONSTRAINT "candidate_step_sent_by_user_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "step_submission" ADD CONSTRAINT "step_submission_candidate_step_id_candidate_step_id_fk" FOREIGN KEY ("candidate_step_id") REFERENCES "public"."candidate_step"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "step_submission" ADD CONSTRAINT "step_submission_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "step_submission_candidate_step_idx" ON "step_submission" USING btree ("candidate_step_id");--> statement-breakpoint
CREATE INDEX "step_submission_application_idx" ON "step_submission" USING btree ("application_id");--> statement-breakpoint
CREATE UNIQUE INDEX "step_submission_one_live_idx" ON "step_submission" USING btree ("candidate_step_id") WHERE "step_submission"."superseded_at" is null;