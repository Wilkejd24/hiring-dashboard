-- Story 6.7: the daily purge. storage_deletion queues stored-file keys (documents/<uuid>, no personal
-- data) for deletion after the purge commits; purge_run keeps each run's counts for the Records page;
-- purge_failure lets the purge set aside, for a week, an application it could not delete.
CREATE TABLE "purge_failure" (
	"application_id" uuid PRIMARY KEY NOT NULL,
	"failures" integer DEFAULT 1 NOT NULL,
	"last_failed_at" timestamp with time zone NOT NULL,
	"last_error_code" text,
	CONSTRAINT "purge_failure_failures_positive" CHECK ("purge_failure"."failures" >= 1),
	CONSTRAINT "purge_failure_error_code_shape" CHECK ("purge_failure"."last_error_code" is null or "purge_failure"."last_error_code" ~ '^[A-Za-z0-9_]{1,60}$')
);
--> statement-breakpoint
CREATE TABLE "purge_run" (
	"id" uuid PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone NOT NULL,
	"applications_purged" integer NOT NULL,
	"applications_skipped" integer NOT NULL,
	"applications_failed" integer NOT NULL,
	"people_purged" integer NOT NULL,
	"documents_purged" integer NOT NULL,
	"files_deleted" integer NOT NULL,
	"files_pending" integer NOT NULL,
	"applicant_links_pruned" integer NOT NULL,
	"share_links_purged" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "storage_deletion" (
	"storage_key" text PRIMARY KEY NOT NULL,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error_code" text,
	CONSTRAINT "storage_deletion_key_shape" CHECK ("storage_deletion"."storage_key" ~ '^[a-z]+/[0-9a-f-]{36}$'),
	CONSTRAINT "storage_deletion_attempts_not_negative" CHECK ("storage_deletion"."attempts" >= 0),
	CONSTRAINT "storage_deletion_error_code_shape" CHECK ("storage_deletion"."last_error_code" is null or "storage_deletion"."last_error_code" ~ '^[A-Za-z0-9_]{1,60}$')
);
--> statement-breakpoint
CREATE INDEX "purge_run_finished_at_idx" ON "purge_run" USING btree ("finished_at");--> statement-breakpoint
-- The app role's rights on the new tables. The default privileges of 0009_app_role already give them; granted again here so the tables never depend on which role ran the migration.
GRANT SELECT, INSERT, UPDATE, DELETE ON "storage_deletion" TO hiring_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "purge_run" TO hiring_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "purge_failure" TO hiring_app;
