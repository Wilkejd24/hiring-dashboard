CREATE TABLE "interview_template" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"type_id" text NOT NULL,
	"length_minutes" integer NOT NULL,
	"place" text,
	"interviewer_note" text,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interview_template_name_length" CHECK (char_length("interview_template"."name") between 1 and 60),
	CONSTRAINT "interview_template_type" CHECK ("interview_template"."type_id" in ('phone', 'video', 'in_person')),
	CONSTRAINT "interview_template_length" CHECK ("interview_template"."length_minutes" in (30, 60, 90))
);
--> statement-breakpoint
CREATE TABLE "interview_template_interviewer" (
	"template_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "interview_template_interviewer_template_id_user_id_pk" PRIMARY KEY("template_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "interview" ADD COLUMN "interviewer_note" text;--> statement-breakpoint
ALTER TABLE "interview_template" ADD CONSTRAINT "interview_template_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_template" ADD CONSTRAINT "interview_template_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_template_interviewer" ADD CONSTRAINT "interview_template_interviewer_template_id_interview_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."interview_template"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_template_interviewer" ADD CONSTRAINT "interview_template_interviewer_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "interview_template_name_lower_idx" ON "interview_template" USING btree (lower("name"));