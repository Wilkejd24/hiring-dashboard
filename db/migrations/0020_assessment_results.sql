CREATE TABLE "assessment_result" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"assessment" text NOT NULL,
	"other_name" text,
	"fields" jsonb NOT NULL,
	"notes" text,
	"document_id" uuid,
	"source" text NOT NULL,
	"recorded_by" uuid,
	"recorded_at" timestamp with time zone NOT NULL,
	"superseded_at" timestamp with time zone,
	CONSTRAINT "assessment_result_other_name_when_other" CHECK (("assessment_result"."assessment" = 'other') = ("assessment_result"."other_name" is not null)),
	CONSTRAINT "assessment_result_assessment_allowed" CHECK ("assessment_result"."assessment" in ('enneagram', 'disc', 'working_genius', 'clifton_strengths', 'other')),
	CONSTRAINT "assessment_result_source_allowed" CHECK ("assessment_result"."source" in ('form', 'step', 'staff')),
	CONSTRAINT "assessment_result_other_name_length" CHECK (char_length("assessment_result"."other_name") <= 80),
	CONSTRAINT "assessment_result_notes_length" CHECK (char_length("assessment_result"."notes") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "assessment_result" ADD CONSTRAINT "assessment_result_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_result" ADD CONSTRAINT "assessment_result_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_result" ADD CONSTRAINT "assessment_result_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessment_result_application_idx" ON "assessment_result" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "assessment_result_document_idx" ON "assessment_result" USING btree ("document_id");