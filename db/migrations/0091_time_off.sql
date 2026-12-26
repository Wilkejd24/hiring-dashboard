CREATE TABLE "time_off" (
	"id" uuid PRIMARY KEY NOT NULL,
	"person_id" uuid NOT NULL,
	"first_day" date NOT NULL,
	"last_day" date NOT NULL,
	"part" text DEFAULT 'all' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"state" text DEFAULT 'asked' NOT NULL,
	"asked_of" uuid,
	"answered_by" uuid,
	"answered_at" timestamp with time zone,
	"reason" text DEFAULT '' NOT NULL,
	"answer_seen_at" timestamp with time zone,
	"emailed_state" text,
	"added_by" uuid,
	"replaces" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "time_off_days_in_order" CHECK ("time_off"."last_day" >= "time_off"."first_day"),
	CONSTRAINT "time_off_part_allowed" CHECK ("time_off"."part" in ('all', 'morning', 'afternoon')),
	CONSTRAINT "time_off_part_of_one_day" CHECK ("time_off"."part" = 'all' or "time_off"."first_day" = "time_off"."last_day"),
	CONSTRAINT "time_off_state_allowed" CHECK ("time_off"."state" in ('asked', 'yes', 'no', 'cancelled')),
	CONSTRAINT "time_off_no_has_reason" CHECK ("time_off"."state" <> 'no' or "time_off"."reason" <> '')
);
--> statement-breakpoint
CREATE TABLE "time_off_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"approver_id" uuid NOT NULL,
	"backup_id" uuid NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "time_off_settings_one_row" CHECK ("time_off_settings"."id" = 1),
	CONSTRAINT "time_off_settings_two_people" CHECK ("time_off_settings"."approver_id" <> "time_off_settings"."backup_id")
);
--> statement-breakpoint
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_person_id_user_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_asked_of_user_id_fk" FOREIGN KEY ("asked_of") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_answered_by_user_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_replaces_time_off_id_fk" FOREIGN KEY ("replaces") REFERENCES "public"."time_off"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_off_settings" ADD CONSTRAINT "time_off_settings_approver_id_user_id_fk" FOREIGN KEY ("approver_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_off_settings" ADD CONSTRAINT "time_off_settings_backup_id_user_id_fk" FOREIGN KEY ("backup_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_off_settings" ADD CONSTRAINT "time_off_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "time_off_person_idx" ON "time_off" USING btree ("person_id","last_day");--> statement-breakpoint
CREATE INDEX "time_off_last_day_idx" ON "time_off" USING btree ("last_day");