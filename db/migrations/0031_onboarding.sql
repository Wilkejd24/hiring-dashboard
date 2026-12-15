-- Epic 8 story 8.1 (AD-E8-1): the start date asked when an application is marked Hired, one onboarding row per application.
-- hiring_app already has SELECT, INSERT, UPDATE, DELETE on new tables through the 0009_app_role default privileges, so no GRANT is needed.
ALTER TYPE "public"."application_history_kind" ADD VALUE 'start_date_set';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE 'start_date_changed';--> statement-breakpoint
CREATE TABLE "onboarding" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"start_date" date NOT NULL,
	"status" text DEFAULT 'not_started' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "onboarding_application_unique" UNIQUE("application_id"),
	CONSTRAINT "onboarding_status_known" CHECK ("onboarding"."status" in ('not_started', 'active', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "onboarding" ADD CONSTRAINT "onboarding_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding" ADD CONSTRAINT "onboarding_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;