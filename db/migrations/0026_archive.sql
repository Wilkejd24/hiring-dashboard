-- Story 6.11 (part 1): archive an applicant added by mistake (E06-REQ-28..33). New columns on an existing table:
-- hiring_app already has SELECT, INSERT, UPDATE, DELETE on "person" (0009_app_role grants and default privileges), so no GRANT is needed.
ALTER TYPE "public"."application_history_kind" ADD VALUE 'archived';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE 'unarchived';--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "archived_by" uuid;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_archived_by_user_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_archived_together" CHECK (("person"."archived_at" is null) = ("person"."archived_by" is null));