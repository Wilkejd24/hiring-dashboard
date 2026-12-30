CREATE TABLE "possession" (
	"id" uuid PRIMARY KEY NOT NULL,
	"person_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"label" text,
	"has" boolean NOT NULL,
	"note" text,
	"given_on" date,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "possession_kind_known" CHECK ("possession"."kind" in ('keys', 'computer', 'charge_card', 'email', 'planning_center', 'drives', 'amazon', 'shared_accounts', 'copy_scans', 'door_name', 'photo', 'other')),
	CONSTRAINT "possession_label_when_other" CHECK (("possession"."kind" = 'other') = ("possession"."label" is not null)),
	CONSTRAINT "possession_label_length" CHECK ("possession"."label" is null or char_length("possession"."label") between 1 and 80),
	CONSTRAINT "possession_note_length" CHECK ("possession"."note" is null or char_length("possession"."note") between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "possession" ADD CONSTRAINT "possession_person_id_user_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "possession" ADD CONSTRAINT "possession_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "possession_person_idx" ON "possession" USING btree ("person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "possession_person_kind_idx" ON "possession" USING btree ("person_id","kind") WHERE "possession"."kind" <> 'other';