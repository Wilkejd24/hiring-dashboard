ALTER TYPE "public"."application_history_kind" ADD VALUE 'onboarding_details_corrected';--> statement-breakpoint
CREATE TABLE "new_hire_details" (
	"onboarding_id" uuid PRIMARY KEY NOT NULL,
	"sealed" bytea NOT NULL,
	"key_version" smallint DEFAULT 1 NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "onboarding_task" ADD COLUMN "acknowledged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "onboarding_task" ADD COLUMN "document_id" uuid;--> statement-breakpoint
ALTER TABLE "new_hire_details" ADD CONSTRAINT "new_hire_details_onboarding_id_onboarding_id_fk" FOREIGN KEY ("onboarding_id") REFERENCES "public"."onboarding"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_task" ADD CONSTRAINT "onboarding_task_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE no action ON UPDATE no action;