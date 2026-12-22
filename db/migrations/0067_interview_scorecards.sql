CREATE TABLE "interview_scorecard" (
	"interview_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"recommendation" text NOT NULL,
	"ratings" jsonb NOT NULL,
	"comment" text,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interview_scorecard_interview_id_user_id_pk" PRIMARY KEY("interview_id","user_id"),
	CONSTRAINT "interview_scorecard_recommendation" CHECK ("interview_scorecard"."recommendation" in ('strong_yes', 'yes', 'unsure', 'no')),
	CONSTRAINT "interview_scorecard_comment_length" CHECK ("interview_scorecard"."comment" is null or char_length("interview_scorecard"."comment") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "interview" ADD COLUMN "scorecard_items" text[];--> statement-breakpoint
ALTER TABLE "interview_template" ADD COLUMN "scorecard_items" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "scorecard_items" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "interview_scorecard" ADD CONSTRAINT "interview_scorecard_interview_id_interview_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."interview"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_scorecard" ADD CONSTRAINT "interview_scorecard_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_scorecard" ADD CONSTRAINT "interview_scorecard_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "interview_scorecard_application_idx" ON "interview_scorecard" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "interview_scorecard_user_idx" ON "interview_scorecard" USING btree ("user_id");