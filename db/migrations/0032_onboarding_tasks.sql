-- Epic 8 story 8.4: the checklist copied onto one person's onboarding (E08-REQ-22..30).
ALTER TYPE "public"."application_history_kind" ADD VALUE 'onboarding_started';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE 'onboarding_task_done';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE 'onboarding_task_skipped';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE 'onboarding_cancelled';--> statement-breakpoint
CREATE TABLE "onboarding_task" (
	"id" uuid PRIMARY KEY NOT NULL,
	"onboarding_id" uuid NOT NULL,
	"copied_from" uuid,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"details" text,
	"assignee_kind" text NOT NULL,
	"assignee_user_id" uuid,
	"hire_task_kind" text,
	"company_file_id" uuid,
	"due_date" date NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"done_at" timestamp with time zone,
	"done_by" uuid,
	"done_note" text,
	"skip_reason" text,
	"skipped_at" timestamp with time zone,
	"skipped_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "onboarding_task_state_known" CHECK ("onboarding_task"."state" in ('open', 'done', 'skipped')),
	CONSTRAINT "onboarding_task_skipped_reason" CHECK (("onboarding_task"."state" = 'skipped') = ("onboarding_task"."skip_reason" is not null)),
	CONSTRAINT "onboarding_task_done_at" CHECK (("onboarding_task"."state" = 'done') = ("onboarding_task"."done_at" is not null)),
	CONSTRAINT "onboarding_task_title_length" CHECK (char_length("onboarding_task"."title") between 1 and 120)
);
--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "template_id" uuid;--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "cancelled_by" uuid;--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "onboarding_task" ADD CONSTRAINT "onboarding_task_onboarding_id_onboarding_id_fk" FOREIGN KEY ("onboarding_id") REFERENCES "public"."onboarding"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_task" ADD CONSTRAINT "onboarding_task_copied_from_onboarding_template_task_id_fk" FOREIGN KEY ("copied_from") REFERENCES "public"."onboarding_template_task"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_task" ADD CONSTRAINT "onboarding_task_assignee_user_id_user_id_fk" FOREIGN KEY ("assignee_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_task" ADD CONSTRAINT "onboarding_task_company_file_id_company_file_id_fk" FOREIGN KEY ("company_file_id") REFERENCES "public"."company_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_task" ADD CONSTRAINT "onboarding_task_done_by_user_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_task" ADD CONSTRAINT "onboarding_task_skipped_by_user_id_fk" FOREIGN KEY ("skipped_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "onboarding_task_onboarding_idx" ON "onboarding_task" USING btree ("onboarding_id","due_date","position");--> statement-breakpoint
CREATE INDEX "onboarding_task_open_due_idx" ON "onboarding_task" USING btree ("state","due_date") WHERE "onboarding_task"."state" = 'open';--> statement-breakpoint
ALTER TABLE "onboarding" ADD CONSTRAINT "onboarding_template_id_onboarding_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."onboarding_template"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding" ADD CONSTRAINT "onboarding_cancelled_by_user_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding" ADD CONSTRAINT "onboarding_cancelled_together" CHECK (("onboarding"."status" = 'cancelled') = ("onboarding"."cancelled_at" is not null and "onboarding"."cancelled_by" is not null and "onboarding"."cancel_reason" is not null));