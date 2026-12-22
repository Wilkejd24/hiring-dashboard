CREATE TABLE "keep_in_mind" (
	"person_id" uuid PRIMARY KEY NOT NULL,
	"note" text,
	"added_by" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "keep_in_mind_note_length" CHECK ("keep_in_mind"."note" is null or char_length("keep_in_mind"."note") <= 300)
);
--> statement-breakpoint
ALTER TABLE "keep_in_mind" ADD CONSTRAINT "keep_in_mind_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "keep_in_mind" ADD CONSTRAINT "keep_in_mind_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
