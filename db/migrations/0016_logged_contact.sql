CREATE TYPE "public"."contact_way" AS ENUM('phone', 'outside_email', 'in_person', 'other');--> statement-breakpoint
CREATE TABLE "logged_contact" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"contacted_on" date NOT NULL,
	"way" "contact_way" NOT NULL,
	"note" text,
	"is_decision" boolean DEFAULT false NOT NULL,
	"logged_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "logged_contact_note_length" CHECK ("logged_contact"."note" is null or char_length("logged_contact"."note") between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "logged_contact" ADD CONSTRAINT "logged_contact_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logged_contact" ADD CONSTRAINT "logged_contact_logged_by_user_id_fk" FOREIGN KEY ("logged_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "logged_contact_application_idx" ON "logged_contact" USING btree ("application_id","contacted_on");