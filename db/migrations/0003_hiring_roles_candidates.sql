CREATE TYPE "public"."application_history_kind" AS ENUM('added', 'imported', 'applied', 'stage_changed', 'declined', 'withdrew', 'hired', 'reopened', 'rating_changed', 'note_added', 'note_edited', 'document_added', 'document_removed');--> statement-breakpoint
CREATE TYPE "public"."application_origin" AS ENUM('added', 'imported', 'applied');--> statement-breakpoint
CREATE TYPE "public"."application_outcome" AS ENUM('hired', 'declined', 'withdrew');--> statement-breakpoint
CREATE TYPE "public"."application_rating" AS ENUM('top_candidate', 'strong', 'maybe', 'not_a_fit');--> statement-breakpoint
CREATE TYPE "public"."role_status" AS ENUM('draft', 'open', 'on_hold', 'filled', 'closed');--> statement-breakpoint
CREATE TABLE "person" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text,
	"phone" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "application" (
	"id" uuid PRIMARY KEY NOT NULL,
	"role_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"setup_version_id" uuid NOT NULL,
	"stage_id" uuid NOT NULL,
	"origin" "application_origin" NOT NULL,
	"source" text,
	"outcome" "application_outcome",
	"outcome_reason" text,
	"decided_at" timestamp with time zone,
	"rating" "application_rating",
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_role_person_unique" UNIQUE("role_id","person_id"),
	CONSTRAINT "application_outcome_reason_with_outcome" CHECK (("application"."outcome" is null) = ("application"."outcome_reason" is null)),
	CONSTRAINT "application_decided_at_with_outcome" CHECK (("application"."outcome" is null) = ("application"."decided_at" is null))
);
--> statement-breakpoint
CREATE TABLE "application_history" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_user_id" uuid,
	"kind" "application_history_kind" NOT NULL,
	"from_value" text,
	"to_value" text,
	"reason" text,
	"subject_id" uuid
);
--> statement-breakpoint
CREATE TABLE "role" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"ministerial" boolean DEFAULT false NOT NULL,
	"works_with_minors" boolean DEFAULT false NOT NULL,
	"status" "role_status" DEFAULT 'draft' NOT NULL,
	"attachment_count" integer,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "role_attachment_count_when_ended" CHECK ("role"."status" not in ('filled', 'closed') or "role"."attachment_count" is not null),
	CONSTRAINT "role_attachment_count_not_negative" CHECK ("role"."attachment_count" is null or "role"."attachment_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "role_setup_version" (
	"id" uuid PRIMARY KEY NOT NULL,
	"role_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"definition" jsonb NOT NULL,
	"locked_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "role_setup_version_role_version_unique" UNIQUE("role_id","version"),
	CONSTRAINT "role_setup_version_positive" CHECK ("role_setup_version"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_setup_version_id_role_setup_version_id_fk" FOREIGN KEY ("setup_version_id") REFERENCES "public"."role_setup_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_history" ADD CONSTRAINT "application_history_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_history" ADD CONSTRAINT "application_history_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role" ADD CONSTRAINT "role_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_setup_version" ADD CONSTRAINT "role_setup_version_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_setup_version" ADD CONSTRAINT "role_setup_version_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "person_email_lower_idx" ON "person" USING btree (lower("email")) WHERE "person"."email" is not null;--> statement-breakpoint
CREATE INDEX "application_person_id_idx" ON "application" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "application_decided_at_idx" ON "application" USING btree ("decided_at");--> statement-breakpoint
CREATE INDEX "application_history_application_occurred_idx" ON "application_history" USING btree ("application_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "role_setup_version_one_unlocked_idx" ON "role_setup_version" USING btree ("role_id") WHERE "role_setup_version"."locked_at" is null;