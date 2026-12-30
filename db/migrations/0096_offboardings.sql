CREATE TABLE "offboarding" (
	"id" uuid PRIMARY KEY NOT NULL,
	"person_id" uuid NOT NULL,
	"runner_id" uuid NOT NULL,
	"last_day" date NOT NULL,
	"started_on" date NOT NULL,
	"same_day" boolean NOT NULL,
	"email_to_id" uuid,
	"shown_at" timestamp with time zone,
	"shown_by" uuid,
	"ended_at" timestamp with time zone,
	"ended_by" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offboarding_runner_not_leaver" CHECK ("offboarding"."runner_id" <> "offboarding"."person_id")
);
--> statement-breakpoint
CREATE TABLE "offboarding_task" (
	"id" uuid PRIMARY KEY NOT NULL,
	"offboarding_id" uuid NOT NULL,
	"part" text NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"details" text,
	"who" text NOT NULL,
	"who_user_id" uuid,
	"takes_back" text,
	"possession_id" uuid,
	"mark" text,
	"done_at" timestamp with time zone,
	"done_by" uuid,
	"skipped_at" timestamp with time zone,
	"skipped_by" uuid,
	"took_back" boolean DEFAULT false NOT NULL,
	CONSTRAINT "offboarding_task_part_known" CHECK ("offboarding_task"."part" in ('know', 'collect', 'turn_off', 'week_after', 'later')),
	CONSTRAINT "offboarding_task_who_known" CHECK ("offboarding_task"."who" in ('supervisor', 'office', 'tech', 'payroll', 'user', 'leaver', 'portal_admin')),
	CONSTRAINT "offboarding_task_takes_back_known" CHECK ("offboarding_task"."takes_back" is null or "offboarding_task"."takes_back" in ('keys', 'computer', 'charge_card', 'email', 'planning_center', 'drives', 'amazon', 'shared_accounts', 'copy_scans', 'door_name', 'photo')),
	CONSTRAINT "offboarding_task_mark_known" CHECK ("offboarding_task"."mark" is null or "offboarding_task"."mark" in ('portal_access', 'receipts', 'leftovers', 'takeover', 'email')),
	CONSTRAINT "offboarding_task_done_or_skipped" CHECK ("offboarding_task"."done_at" is null or "offboarding_task"."skipped_at" is null),
	CONSTRAINT "offboarding_task_title_length" CHECK (char_length("offboarding_task"."title") between 1 and 120),
	CONSTRAINT "offboarding_task_details_length" CHECK ("offboarding_task"."details" is null or char_length("offboarding_task"."details") between 1 and 2000)
);
--> statement-breakpoint
ALTER TABLE "offboarding" ADD CONSTRAINT "offboarding_person_id_user_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offboarding" ADD CONSTRAINT "offboarding_runner_id_user_id_fk" FOREIGN KEY ("runner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offboarding" ADD CONSTRAINT "offboarding_email_to_id_user_id_fk" FOREIGN KEY ("email_to_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offboarding" ADD CONSTRAINT "offboarding_shown_by_user_id_fk" FOREIGN KEY ("shown_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offboarding" ADD CONSTRAINT "offboarding_ended_by_user_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offboarding" ADD CONSTRAINT "offboarding_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offboarding_task" ADD CONSTRAINT "offboarding_task_offboarding_id_offboarding_id_fk" FOREIGN KEY ("offboarding_id") REFERENCES "public"."offboarding"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offboarding_task" ADD CONSTRAINT "offboarding_task_who_user_id_user_id_fk" FOREIGN KEY ("who_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offboarding_task" ADD CONSTRAINT "offboarding_task_possession_id_possession_id_fk" FOREIGN KEY ("possession_id") REFERENCES "public"."possession"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offboarding_task" ADD CONSTRAINT "offboarding_task_done_by_user_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offboarding_task" ADD CONSTRAINT "offboarding_task_skipped_by_user_id_fk" FOREIGN KEY ("skipped_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "offboarding_person_idx" ON "offboarding" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "offboarding_task_offboarding_idx" ON "offboarding_task" USING btree ("offboarding_id");--> statement-breakpoint
CREATE INDEX "offboarding_task_who_idx" ON "offboarding_task" USING btree ("who_user_id");