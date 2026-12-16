CREATE TABLE "interview" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"title" text NOT NULL,
	"type_name" text,
	"status" text NOT NULL,
	"starts_at" timestamp with time zone,
	"length_minutes" integer NOT NULL,
	"place_kind" text NOT NULL,
	"place" text,
	"meet_url" text,
	"note" text,
	"via" text,
	"google_event_id" text,
	"ical_uid" text,
	"sequence" integer DEFAULT 0 NOT NULL,
	"scheduled_by" uuid NOT NULL,
	"calendar_owner_id" uuid,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancel_note" text,
	"google_change" text,
	"google_change_at" timestamp with time zone,
	"google_change_dismissed_at" timestamp with time zone,
	"google_checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interview_title_length" CHECK (char_length("interview"."title") between 1 and 120),
	CONSTRAINT "interview_type_name_length" CHECK ("interview"."type_name" is null or char_length("interview"."type_name") between 1 and 60),
	CONSTRAINT "interview_status_known" CHECK ("interview"."status" in ('scheduled', 'offered', 'cancelled')),
	CONSTRAINT "interview_scheduled_starts" CHECK ("interview"."status" <> 'scheduled' or "interview"."starts_at" is not null),
	CONSTRAINT "interview_length_range" CHECK ("interview"."length_minutes" between 1 and 1440),
	CONSTRAINT "interview_place_kind_known" CHECK ("interview"."place_kind" in ('meet', 'in_person', 'phone', 'video')),
	CONSTRAINT "interview_place_length" CHECK ("interview"."place" is null or char_length("interview"."place") <= 500),
	CONSTRAINT "interview_place_given" CHECK ("interview"."place_kind" = 'meet' or "interview"."place" is not null),
	CONSTRAINT "interview_note_length" CHECK ("interview"."note" is null or char_length("interview"."note") <= 1000),
	CONSTRAINT "interview_via_known" CHECK ("interview"."via" is null or "interview"."via" in ('google', 'ics')),
	CONSTRAINT "interview_scheduled_via" CHECK ("interview"."status" <> 'scheduled' or "interview"."via" is not null),
	CONSTRAINT "interview_google_event_via" CHECK ("interview"."via" = 'google' or "interview"."google_event_id" is null),
	CONSTRAINT "interview_sequence_range" CHECK ("interview"."sequence" >= 0),
	CONSTRAINT "interview_cancel_note_length" CHECK ("interview"."cancel_note" is null or char_length("interview"."cancel_note") <= 1000),
	CONSTRAINT "interview_cancelled_at" CHECK (("interview"."status" = 'cancelled') = ("interview"."cancelled_at" is not null)),
	CONSTRAINT "interview_google_change_known" CHECK ("interview"."google_change" is null or "interview"."google_change" in ('moved', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "interview_interviewer" (
	"interview_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interview_interviewer_interview_id_user_id_pk" PRIMARY KEY("interview_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "scheduling_settings" ADD COLUMN "interview_types" jsonb;--> statement-breakpoint
ALTER TABLE "interview" ADD CONSTRAINT "interview_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview" ADD CONSTRAINT "interview_scheduled_by_user_id_fk" FOREIGN KEY ("scheduled_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview" ADD CONSTRAINT "interview_calendar_owner_id_user_id_fk" FOREIGN KEY ("calendar_owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview" ADD CONSTRAINT "interview_cancelled_by_user_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_interviewer" ADD CONSTRAINT "interview_interviewer_interview_id_interview_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."interview"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_interviewer" ADD CONSTRAINT "interview_interviewer_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "interview_application_idx" ON "interview" USING btree ("application_id","starts_at");--> statement-breakpoint
CREATE INDEX "interview_scheduled_idx" ON "interview" USING btree ("starts_at") WHERE "interview"."status" = 'scheduled';--> statement-breakpoint
CREATE INDEX "interview_scheduled_google_idx" ON "interview" USING btree ("starts_at") WHERE "interview"."status" = 'scheduled' and "interview"."via" = 'google';--> statement-breakpoint
CREATE INDEX "interview_interviewer_user_idx" ON "interview_interviewer" USING btree ("user_id");