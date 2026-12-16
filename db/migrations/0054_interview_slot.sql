CREATE TABLE "interview_slot" (
	"id" uuid PRIMARY KEY NOT NULL,
	"interview_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interview_slot_time_unique" UNIQUE("interview_id","starts_at")
);
--> statement-breakpoint
ALTER TABLE "interview" DROP CONSTRAINT "interview_status_known";--> statement-breakpoint
ALTER TABLE "interview" ADD COLUMN "requested_starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "interview" ADD COLUMN "requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "interview" ADD COLUMN "offer_mode" text;--> statement-breakpoint
ALTER TABLE "interview" ADD COLUMN "window_days" integer;--> statement-breakpoint
ALTER TABLE "interview" ADD COLUMN "offered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "interview" ADD COLUMN "none_work_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "interview" ADD COLUMN "none_work_note" text;--> statement-breakpoint
ALTER TABLE "interview" ADD COLUMN "fallback_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "interview" ADD COLUMN "fallback_dismissed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "interview_slot" ADD CONSTRAINT "interview_slot_interview_id_interview_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."interview"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview" ADD CONSTRAINT "interview_requested_fields" CHECK ("interview"."status" <> 'requested' or ("interview"."requested_starts_at" is not null and "interview"."requested_at" is not null));--> statement-breakpoint
ALTER TABLE "interview" ADD CONSTRAINT "interview_offered_at" CHECK ("interview"."status" <> 'offered' or "interview"."offered_at" is not null);--> statement-breakpoint
ALTER TABLE "interview" ADD CONSTRAINT "interview_offer_mode_known" CHECK ("interview"."offer_mode" is null or "interview"."offer_mode" in ('open', 'slots'));--> statement-breakpoint
ALTER TABLE "interview" ADD CONSTRAINT "interview_offered_mode" CHECK ("interview"."status" <> 'offered' or "interview"."offer_mode" is not null);--> statement-breakpoint
ALTER TABLE "interview" ADD CONSTRAINT "interview_window_days_range" CHECK ("interview"."window_days" is null or "interview"."window_days" between 1 and 60);--> statement-breakpoint
ALTER TABLE "interview" ADD CONSTRAINT "interview_none_work_note_length" CHECK ("interview"."none_work_note" is null or char_length("interview"."none_work_note") <= 500);--> statement-breakpoint
ALTER TABLE "interview" ADD CONSTRAINT "interview_none_work_note_at" CHECK ("interview"."none_work_note" is null or "interview"."none_work_at" is not null);--> statement-breakpoint
ALTER TABLE "interview" ADD CONSTRAINT "interview_status_known" CHECK ("interview"."status" in ('scheduled', 'offered', 'requested', 'cancelled'));