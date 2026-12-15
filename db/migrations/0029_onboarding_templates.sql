CREATE TABLE "company_file" (
	"id" uuid PRIMARY KEY NOT NULL,
	"storage_key" text NOT NULL,
	"file_name" text NOT NULL,
	"media_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "company_file_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "company_file_media_type_allowed" CHECK ("company_file"."media_type" in ('application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword', 'text/plain', 'image/jpeg', 'image/png', 'application/vnd.oasis.opendocument.text')),
	CONSTRAINT "company_file_size_positive" CHECK ("company_file"."byte_size" > 0)
);
--> statement-breakpoint
CREATE TABLE "onboarding_template" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"retired_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "onboarding_template_name_length" CHECK (char_length("onboarding_template"."name") between 1 and 120)
);
--> statement-breakpoint
CREATE TABLE "onboarding_template_task" (
	"id" uuid PRIMARY KEY NOT NULL,
	"template_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"details" text,
	"assignee_kind" text NOT NULL,
	"assignee_user_id" uuid,
	"due_day" integer NOT NULL,
	"only_if_minors" boolean DEFAULT false NOT NULL,
	"only_if_ministerial" boolean DEFAULT false NOT NULL,
	"hire_task_kind" text,
	"company_file_id" uuid,
	CONSTRAINT "onboarding_template_task_title_length" CHECK (char_length("onboarding_template_task"."title") between 1 and 120),
	CONSTRAINT "onboarding_template_task_details_length" CHECK ("onboarding_template_task"."details" is null or char_length("onboarding_template_task"."details") between 1 and 2000),
	CONSTRAINT "onboarding_template_task_due_day_range" CHECK ("onboarding_template_task"."due_day" between -60 and 90),
	CONSTRAINT "onboarding_template_task_assignee_kind" CHECK ("onboarding_template_task"."assignee_kind" in ('hiring_manager', 'user', 'new_hire')),
	CONSTRAINT "onboarding_template_task_hire_kind" CHECK ("onboarding_template_task"."hire_task_kind" is null or "onboarding_template_task"."hire_task_kind" in ('acknowledge', 'upload', 'details', 'tick')),
	CONSTRAINT "onboarding_template_task_user_assignee" CHECK (("onboarding_template_task"."assignee_kind" = 'user') = ("onboarding_template_task"."assignee_user_id" is not null)),
	CONSTRAINT "onboarding_template_task_new_hire_kind" CHECK (("onboarding_template_task"."assignee_kind" = 'new_hire') = ("onboarding_template_task"."hire_task_kind" is not null)),
	CONSTRAINT "onboarding_template_task_file_only_acknowledge" CHECK ("onboarding_template_task"."company_file_id" is null or "onboarding_template_task"."hire_task_kind" = 'acknowledge')
);
--> statement-breakpoint
ALTER TABLE "company_file" ADD CONSTRAINT "company_file_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_template" ADD CONSTRAINT "onboarding_template_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_template" ADD CONSTRAINT "onboarding_template_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_template_task" ADD CONSTRAINT "onboarding_template_task_template_id_onboarding_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."onboarding_template"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_template_task" ADD CONSTRAINT "onboarding_template_task_assignee_user_id_user_id_fk" FOREIGN KEY ("assignee_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_template_task" ADD CONSTRAINT "onboarding_template_task_company_file_id_company_file_id_fk" FOREIGN KEY ("company_file_id") REFERENCES "public"."company_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "onboarding_template_name_lower_idx" ON "onboarding_template" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "onboarding_template_task_template_idx" ON "onboarding_template_task" USING btree ("template_id","due_day","position");--> statement-breakpoint
-- E08-REQ-20: the starter template "New staff member" and its eight tasks, with fixed ids
-- (src/hiring/onboarding-template-model.ts holds the same rows). Church content: no creator.
INSERT INTO "onboarding_template" ("id", "name") VALUES ('0193c000-0000-7000-8000-0000000000e1', 'New staff member');--> statement-breakpoint
INSERT INTO "onboarding_template_task" ("id", "template_id", "position", "title", "assignee_kind", "hire_task_kind", "due_day", "only_if_minors") VALUES
	('0193c000-0000-7000-8000-0000000000f1', '0193c000-0000-7000-8000-0000000000e1', 1, 'Send the welcome', 'hiring_manager', NULL, -14, false),
	('0193c000-0000-7000-8000-0000000000f2', '0193c000-0000-7000-8000-0000000000e1', 2, 'Prepare the workspace and keys', 'hiring_manager', NULL, -3, false),
	('0193c000-0000-7000-8000-0000000000f3', '0193c000-0000-7000-8000-0000000000e1', 3, 'Church email account', 'hiring_manager', NULL, -3, false),
	('0193c000-0000-7000-8000-0000000000f4', '0193c000-0000-7000-8000-0000000000e1', 4, 'Staff handbook acknowledged', 'new_hire', 'acknowledge', -3, false),
	('0193c000-0000-7000-8000-0000000000f5', '0193c000-0000-7000-8000-0000000000e1', 5, 'Emergency contact', 'new_hire', 'details', -3, false),
	('0193c000-0000-7000-8000-0000000000f6', '0193c000-0000-7000-8000-0000000000e1', 6, 'Child-safety policy acknowledged', 'new_hire', 'acknowledge', -3, true),
	('0193c000-0000-7000-8000-0000000000f7', '0193c000-0000-7000-8000-0000000000e1', 7, 'First-day welcome', 'hiring_manager', NULL, 0, false),
	('0193c000-0000-7000-8000-0000000000f8', '0193c000-0000-7000-8000-0000000000e1', 8, '30-day check-in', 'hiring_manager', NULL, 30, false);
