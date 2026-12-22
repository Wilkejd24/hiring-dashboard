ALTER TABLE "interview" ADD COLUMN "first_declined_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "interview" ADD COLUMN "declined_starts" timestamp with time zone[];--> statement-breakpoint
ALTER TABLE "interview_interviewer" ADD COLUMN "answer" text;--> statement-breakpoint
ALTER TABLE "interview_interviewer" ADD COLUMN "answered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "interview_interviewer" ADD COLUMN "answered_request" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "interview_interviewer" ADD COLUMN "answered_by" uuid;--> statement-breakpoint
ALTER TABLE "interview_interviewer" ADD CONSTRAINT "interview_interviewer_answered_by_user_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;