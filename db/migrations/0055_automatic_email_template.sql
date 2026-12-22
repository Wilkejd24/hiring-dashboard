CREATE TABLE "automatic_email_template" (
	"key" text PRIMARY KEY NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "automatic_email_template_subject_length" CHECK (char_length("automatic_email_template"."subject") between 1 and 200),
	CONSTRAINT "automatic_email_template_body_length" CHECK (char_length("automatic_email_template"."body") between 1 and 10000)
);
--> statement-breakpoint
ALTER TABLE "automatic_email_template" ADD CONSTRAINT "automatic_email_template_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;