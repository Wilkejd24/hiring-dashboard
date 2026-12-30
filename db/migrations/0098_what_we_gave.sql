CREATE TABLE "onboarding_extra" (
	"id" uuid PRIMARY KEY NOT NULL,
	"onboarding_id" uuid NOT NULL,
	"label" text NOT NULL,
	"note" text,
	"given_on" date NOT NULL,
	"added_by" uuid NOT NULL,
	CONSTRAINT "onboarding_extra_label_length" CHECK (char_length("onboarding_extra"."label") between 1 and 80),
	CONSTRAINT "onboarding_extra_note_length" CHECK ("onboarding_extra"."note" is null or char_length("onboarding_extra"."note") between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "staff_user_id" uuid;--> statement-breakpoint
ALTER TABLE "onboarding_task" ADD COLUMN "gives" text;--> statement-breakpoint
ALTER TABLE "onboarding_task" ADD COLUMN "given_note" text;--> statement-breakpoint
ALTER TABLE "onboarding_template_task" ADD COLUMN "gives" text;--> statement-breakpoint
ALTER TABLE "possession" ADD COLUMN "onboarding_id" uuid;--> statement-breakpoint
ALTER TABLE "onboarding_extra" ADD CONSTRAINT "onboarding_extra_onboarding_id_onboarding_id_fk" FOREIGN KEY ("onboarding_id") REFERENCES "public"."onboarding"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_extra" ADD CONSTRAINT "onboarding_extra_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "onboarding_extra_onboarding_idx" ON "onboarding_extra" USING btree ("onboarding_id");--> statement-breakpoint
ALTER TABLE "onboarding" ADD CONSTRAINT "onboarding_staff_user_id_user_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_task" ADD CONSTRAINT "onboarding_task_given_note_length" CHECK ("onboarding_task"."given_note" is null or char_length("onboarding_task"."given_note") between 1 and 80);--> statement-breakpoint
ALTER TABLE "onboarding_template_task" ADD CONSTRAINT "onboarding_template_task_gives_known" CHECK ("onboarding_template_task"."gives" is null or ("onboarding_template_task"."gives" in ('keys', 'computer', 'charge_card', 'email', 'planning_center', 'drives', 'amazon', 'shared_accounts', 'copy_scans', 'door_name', 'photo', 'portal') and "onboarding_template_task"."assignee_kind" <> 'new_hire'));--> statement-breakpoint
-- Story 26.10: what the steps of the church's own list give. Only that new list; no other template is touched.
UPDATE "onboarding_template_task" t SET "gives" = v.gives
FROM (VALUES
	('Set up email in Google and add them to the church calendar', 'email'),
	('Invite them to the staff portal and choose their modules', 'portal'),
	('Access to Planning Center', 'planning_center'),
	('Access to OneDrive and the Shared staff Drive', 'drives'),
	('Add their email to the copy machine for scans', 'copy_scans'),
	('Accounts the role needs, such as Amazon', 'amazon'),
	('Name and title on the door', 'door_name'),
	('Hand over keys and fob', 'keys'),
	('Hand over the computer or iPad', 'computer'),
	('Hand over the charge card', 'charge_card'),
	('Photo and bio in the app and on the website', 'photo')
) AS v(title, gives)
WHERE t."template_id" = '0193c000-0000-7000-8000-00000000b000' AND t."title" = v.title;
