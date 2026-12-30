CREATE TABLE "offboarding_step" (
	"id" uuid PRIMARY KEY NOT NULL,
	"part" text NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"details" text,
	"who" text NOT NULL,
	"who_user_id" uuid,
	"takes_back" text,
	"mark" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offboarding_step_part_known" CHECK ("offboarding_step"."part" in ('know', 'collect', 'turn_off', 'week_after', 'later')),
	CONSTRAINT "offboarding_step_who_known" CHECK ("offboarding_step"."who" in ('supervisor', 'office', 'tech', 'payroll', 'user', 'leaver', 'portal_admin')),
	CONSTRAINT "offboarding_step_user_who" CHECK (("offboarding_step"."who" = 'user') = ("offboarding_step"."who_user_id" is not null)),
	CONSTRAINT "offboarding_step_takes_back_known" CHECK ("offboarding_step"."takes_back" is null or "offboarding_step"."takes_back" in ('keys', 'computer', 'charge_card', 'email', 'planning_center', 'drives', 'amazon', 'shared_accounts', 'copy_scans', 'door_name', 'photo')),
	CONSTRAINT "offboarding_step_mark_known" CHECK ("offboarding_step"."mark" is null or "offboarding_step"."mark" in ('portal_access', 'receipts', 'leftovers', 'takeover', 'email')),
	CONSTRAINT "offboarding_step_title_length" CHECK (char_length("offboarding_step"."title") between 1 and 120),
	CONSTRAINT "offboarding_step_details_length" CHECK ("offboarding_step"."details" is null or char_length("offboarding_step"."details") between 1 and 2000)
);
--> statement-breakpoint
CREATE TABLE "staff_job" (
	"job" text PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_job_known" CHECK ("staff_job"."job" in ('office', 'tech', 'payroll'))
);
--> statement-breakpoint
ALTER TABLE "onboarding_template_task" DROP CONSTRAINT "onboarding_template_task_assignee_kind";--> statement-breakpoint
ALTER TABLE "offboarding_step" ADD CONSTRAINT "offboarding_step_who_user_id_user_id_fk" FOREIGN KEY ("who_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offboarding_step" ADD CONSTRAINT "offboarding_step_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_job" ADD CONSTRAINT "staff_job_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_job" ADD CONSTRAINT "staff_job_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "offboarding_step_part_idx" ON "offboarding_step" USING btree ("part","position");--> statement-breakpoint
CREATE UNIQUE INDEX "offboarding_step_mark_idx" ON "offboarding_step" USING btree ("mark");--> statement-breakpoint
ALTER TABLE "onboarding_template_task" ADD CONSTRAINT "onboarding_template_task_assignee_kind" CHECK ("onboarding_template_task"."assignee_kind" in ('hiring_manager', 'office', 'tech', 'payroll', 'user', 'new_hire'));--> statement-breakpoint
-- Story 26.2: the offboarding list as it starts (data/offboarding/starter-steps.ts).
INSERT INTO "offboarding_step" ("id", "part", "position", "title", "details", "who", "takes_back", "mark") VALUES
	('0193c000-0000-7000-8000-000000000a01', 'know', 1, 'Tell payroll', 'Final pay, the salary worksheet, and when insurance ends.', 'office', NULL, NULL),
	('0193c000-0000-7000-8000-000000000a02', 'know', 2, 'Move their files to the shared drive', NULL, 'leaver', NULL, NULL),
	('0193c000-0000-7000-8000-000000000a03', 'know', 3, 'Decide who takes over their work, and who gets their email', NULL, 'supervisor', NULL, 'takeover'),
	('0193c000-0000-7000-8000-000000000a04', 'know', 4, 'Decide who tells the staff and the congregation, and when', NULL, 'supervisor', NULL, NULL),
	('0193c000-0000-7000-8000-000000000a05', 'collect', 1, 'Keys and fob', NULL, 'office', 'keys', NULL),
	('0193c000-0000-7000-8000-000000000a06', 'collect', 2, 'Computer or iPad', NULL, 'tech', 'computer', NULL),
	('0193c000-0000-7000-8000-000000000a07', 'collect', 3, 'Charge card', NULL, 'office', 'charge_card', NULL),
	('0193c000-0000-7000-8000-000000000a08', 'collect', 4, 'Last receipts and mileage', NULL, 'leaver', NULL, 'receipts'),
	('0193c000-0000-7000-8000-000000000a09', 'turn_off', 1, 'Email', E'1. Change the password.\n2. Sign them out everywhere.\n3. Send new mail to someone else.\nDon’t suspend the account yet: that stops new mail from arriving.', 'tech', 'email', 'email'),
	('0193c000-0000-7000-8000-000000000a0a', 'turn_off', 2, 'Staff portal', NULL, 'portal_admin', NULL, 'portal_access'),
	('0193c000-0000-7000-8000-000000000a0b', 'turn_off', 3, 'OneDrive and the Shared staff Drive', NULL, 'tech', 'drives', NULL),
	('0193c000-0000-7000-8000-000000000a0c', 'turn_off', 4, 'Planning Center', NULL, 'office', 'planning_center', NULL),
	('0193c000-0000-7000-8000-000000000a0d', 'turn_off', 5, 'Charge account online', NULL, 'office', 'charge_card', NULL),
	('0193c000-0000-7000-8000-000000000a0e', 'turn_off', 6, 'Amazon', NULL, 'office', 'amazon', NULL),
	('0193c000-0000-7000-8000-000000000a0f', 'turn_off', 7, 'Passwords of every shared account they used', 'Change each one, and update the account spreadsheet.', 'office', 'shared_accounts', NULL),
	('0193c000-0000-7000-8000-000000000a10', 'turn_off', 8, 'Church calendar', NULL, 'tech', 'email', NULL),
	('0193c000-0000-7000-8000-000000000a11', 'turn_off', 9, 'Copy machine scans', NULL, 'tech', 'copy_scans', NULL),
	('0193c000-0000-7000-8000-000000000a12', 'week_after', 1, 'Photo off the app and the website', NULL, 'office', 'photo', NULL),
	('0193c000-0000-7000-8000-000000000a13', 'week_after', 2, 'Name off the door', NULL, 'office', 'door_name', NULL),
	('0193c000-0000-7000-8000-000000000a14', 'week_after', 3, 'Finish what the portal still lists for them', NULL, 'supervisor', NULL, 'leftovers'),
	('0193c000-0000-7000-8000-000000000a15', 'week_after', 4, 'Final pay', 'By the next regular payday.', 'payroll', NULL, NULL),
	('0193c000-0000-7000-8000-000000000a16', 'later', 1, 'Stop passing on their email, and close the account', NULL, 'tech', 'email', NULL);
